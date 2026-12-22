import { vi } from "vitest";
import { fakeRedis } from "./fake-redis";

const ENV_NAMES = [
  "UPSTASH_REDIS_REST_URL",
  "UPSTASH_REDIS_REST_TOKEN",
  "ADMIN_PASSWORD",
  "SESSION_SECRET",
  "RESEND_API_KEY",
  "LOR_NOTIFY_EMAIL",
  "ANTHROPIC_API_KEY",
];

/**
 * Start a test from a clean slate: no real environment, empty fake Redis, and
 * fresh modules (src/lib/kv.ts remembers its client between calls).
 */
export function freshApp(env: Record<string, string> = {}) {
  vi.resetModules();
  fakeRedis.reset();
  for (const name of ENV_NAMES) vi.stubEnv(name, "");
  for (const [name, value] of Object.entries(env)) vi.stubEnv(name, value);
}

/** Turns the fake Redis on. The address is never contacted. */
export const REDIS_ENV = {
  UPSTASH_REDIS_REST_URL: "https://redis.test.invalid",
  UPSTASH_REDIS_REST_TOKEN: "test-token",
};
