/**
 * In-memory stand-in for the parts of @upstash/redis this app uses.
 *
 * Like the real client, values are stored as strings and JSON is parsed on the
 * way out. The Lua scripts in src/lib/kv.ts can't run here, so `eval` carries a
 * plain re-implementation of each and refuses any script it doesn't know.
 */

type Zset = Map<string, number>;
type SetOptions = { nx?: boolean; ex?: number };
type ZaddOptions = { nx?: boolean };
type ZaddMember = { score: number; member: string };

export class FakeRedisServer {
  strings = new Map<string, string>();
  sets = new Map<string, Set<string>>();
  zsets = new Map<string, Zset>();
  /** key → seconds, as last passed to EXPIRE or SET EX. */
  ttl = new Map<string, number>();
  /** Set to make every command fail, as an outage would. */
  down = false;
  /** Runs before each command; lets a test interleave another writer. */
  beforeCommand: ((name: string, key: string) => void | Promise<void>) | null = null;

  reset() {
    this.strings.clear();
    this.sets.clear();
    this.zsets.clear();
    this.ttl.clear();
    this.down = false;
    this.beforeCommand = null;
  }

  /** Read a stored JSON value directly, bypassing the client. */
  peek<T>(key: string): T | null {
    const raw = this.strings.get(key);
    return raw === undefined ? null : (JSON.parse(raw) as T);
  }

  put(key: string, value: unknown) {
    this.strings.set(key, JSON.stringify(value));
  }
}

// Kept on globalThis so tests and app code share one store even after
// vi.resetModules() has loaded this file a second time.
const shared = globalThis as unknown as { __fakeRedis?: FakeRedisServer };
export const fakeRedis = (shared.__fakeRedis ??= new FakeRedisServer());

function decode(raw: string | undefined): unknown {
  if (raw === undefined) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return raw;
  }
}

const encode = (v: unknown) => (typeof v === "string" ? v : JSON.stringify(v));

/** Commands, each run atomically (no awaits inside). */
const commands = {
  get: (key: string) => decode(fakeRedis.strings.get(key)),
  mget: (...keys: string[]) => keys.flat().map((k) => decode(fakeRedis.strings.get(k))),
  set: (key: string, value: unknown, opts?: SetOptions) => {
    if (opts?.nx && fakeRedis.strings.has(key)) return null;
    fakeRedis.strings.set(key, encode(value));
    if (opts?.ex) fakeRedis.ttl.set(key, opts.ex);
    return "OK";
  },
  incr: (key: string) => {
    const next = Number(fakeRedis.strings.get(key) ?? 0) + 1;
    if (!Number.isInteger(next)) throw new Error("ERR value is not an integer or out of range");
    fakeRedis.strings.set(key, String(next));
    return next;
  },
  decr: (key: string) => {
    const next = Number(fakeRedis.strings.get(key) ?? 0) - 1;
    fakeRedis.strings.set(key, String(next));
    return next;
  },
  expire: (key: string, seconds: number) => {
    fakeRedis.ttl.set(key, seconds);
    return 1;
  },
  del: (...keys: string[]) => {
    let n = 0;
    for (const k of keys) if (fakeRedis.strings.delete(k)) n++;
    return n;
  },
  sadd: (key: string, ...members: string[]) => {
    const s = fakeRedis.sets.get(key) ?? new Set<string>();
    members.forEach((m) => s.add(m));
    fakeRedis.sets.set(key, s);
    return members.length;
  },
  smembers: (key: string) => [...(fakeRedis.sets.get(key) ?? [])],
  zadd: (key: string, ...args: (ZaddOptions | ZaddMember)[]) => {
    const z = fakeRedis.zsets.get(key) ?? new Map<string, number>();
    const opts = args.find((a): a is ZaddOptions => !("member" in a)) ?? {};
    let added = 0;
    for (const a of args) {
      if (!("member" in a)) continue;
      if (z.has(a.member) && opts.nx) continue;
      if (!z.has(a.member)) added++;
      z.set(a.member, a.score);
    }
    fakeRedis.zsets.set(key, z);
    return added;
  },
  zrem: (key: string, ...members: string[]) => {
    const z = fakeRedis.zsets.get(key);
    return members.filter((m) => z?.delete(m)).length;
  },
  zrange: (key: string, start: number, stop: number, opts?: { rev?: boolean }) => {
    const sorted = [...(fakeRedis.zsets.get(key) ?? [])]
      .sort((a, b) => a[1] - b[1] || (a[0] < b[0] ? -1 : 1))
      .map(([m]) => m);
    if (opts?.rev) sorted.reverse();
    return sorted.slice(start, stop === -1 ? undefined : stop + 1);
  },
  eval: (script: string, keys: string[], args: string[]) => {
    const s = fakeRedis.strings;
    // CAS_SCRIPT: write only if the version key still holds what was read.
    if (script.includes("cur == ARGV[1]")) {
      const cur = s.get(keys[1]);
      if (cur === args[0] || (cur === undefined && args[0] === "")) {
        s.set(keys[0], args[1]);
        s.set(keys[1], String(Number(cur ?? 0) + 1));
        return 1;
      }
      return 0;
    }
    // INCR_HEAL_SCRIPT: clear a literal "null", then increment.
    if (script.includes("v == 'null'")) {
      if (s.get(keys[0]) === "null") s.delete(keys[0]);
      return commands.incr(keys[0]);
    }
    // BLIND_SET_SCRIPT: write and bump the version.
    if (script.includes("redis.call('SET', KEYS[1], ARGV[1])")) {
      s.set(keys[0], args[0]);
      s.set(keys[1], String(Number(s.get(keys[1]) ?? 0) + 1));
      return 1;
    }
    throw new Error("fake-redis: unknown Lua script");
  },
};

type CommandName = keyof typeof commands;
const names = Object.keys(commands) as CommandName[];

async function run(name: CommandName, args: unknown[]): Promise<unknown> {
  if (fakeRedis.down) throw new Error("fake-redis: connection refused");
  await fakeRedis.beforeCommand?.(name, String(Array.isArray(args[0]) ? args[0][0] : args[0]));
  return (commands[name] as (...a: unknown[]) => unknown)(...args);
}

function queued() {
  const calls: [CommandName, unknown[]][] = [];
  const q: Record<string, unknown> = {
    exec: async () => {
      if (fakeRedis.down) throw new Error("fake-redis: connection refused");
      await fakeRedis.beforeCommand?.("exec", calls.map(([n]) => n).join(","));
      return calls.map(([n, a]) => (commands[n] as (...x: unknown[]) => unknown)(...a));
    },
  };
  for (const n of names) {
    q[n] = (...args: unknown[]) => {
      calls.push([n, args]);
      return q;
    };
  }
  return q;
}

/** Drop-in for `new Redis({ url, token })`. Every instance shares one store. */
export class Redis {
  constructor() {
    for (const n of names) {
      (this as unknown as Record<string, unknown>)[n] = (...args: unknown[]) => run(n, args);
    }
  }
  pipeline = queued;
  multi = queued;
}
