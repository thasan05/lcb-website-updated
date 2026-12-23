import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest, type NextResponse } from "next/server";
import { freshApp, REDIS_ENV } from "../helpers/setup";
import { fakeRedis } from "../helpers/fake-redis";

vi.mock("@upstash/redis", () => import("../helpers/fake-redis"));

const PASSWORD = "correct horse battery staple";
const SECRET = "unit-test-secret";
const COOKIE = "lcb_admin_session";

function login(body: unknown, ip = "203.0.113.7") {
  return new NextRequest("http://localhost:3000/api/admin/auth", {
    method: "POST",
    headers: { "content-type": "application/json", "x-vercel-forwarded-for": ip },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

const route = () => import("@/app/api/admin/auth/route");
const cookieOf = (res: Response) => (res as NextResponse).cookies.get(COOKIE);

beforeEach(() => freshApp({ ...REDIS_ENV, ADMIN_PASSWORD: PASSWORD, SESSION_SECRET: SECRET }));

describe("POST /api/admin/auth", () => {
  it("sets a locked-down session cookie for the right password", async () => {
    const { POST } = await route();
    const res = await POST(login({ password: PASSWORD }));
    expect(res.status).toBe(200);

    const cookie = cookieOf(res);
    expect(cookie).toMatchObject({ httpOnly: true, sameSite: "strict", path: "/", maxAge: 604800 });
    const { verifySessionToken } = await import("@/lib/token");
    expect(await verifySessionToken(cookie!.value, SECRET)).toBe(true);
    expect(JSON.stringify(await res.json())).not.toContain(PASSWORD);
  });

  it("marks the cookie secure in production", async () => {
    vi.stubEnv("NODE_ENV", "production");
    const { POST } = await route();
    const res = await POST(login({ password: PASSWORD }));
    expect(res.headers.get("set-cookie")).toMatch(/;\s*Secure/i);
  });

  it.each([
    ["a wrong password", "nope"],
    ["an empty password", ""],
    ["a prefix of the password", PASSWORD.slice(0, -1)],
    ["the password with extra text", `${PASSWORD}x`],
    ["the password padded with NUL bytes", `${PASSWORD}\0`],
  ])("refuses %s", async (_name, password) => {
    const { POST } = await route();
    const res = await POST(login({ password }));
    expect(res.status).toBe(401);
    expect(cookieOf(res)).toBeUndefined();
  });

  it.each([
    ["not JSON", "{"],
    ["null", "null"],
    ["no password", {}],
    ["a password that isn't text", { password: 1 }],
  ])("answers 400 to %s", async (_name, body) => {
    const { POST } = await route();
    expect((await POST(login(body))).status).toBe(400);
  });

  it.each(["ADMIN_PASSWORD", "SESSION_SECRET"])("never logs anyone in while %s is unset", async (name) => {
    vi.stubEnv(name, "");
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { POST } = await route();
    const res = await POST(login({ password: "" }));
    expect(res.status).toBe(500);
    expect(cookieOf(res)).toBeUndefined();
  });

  it("blocks the sixth attempt from one address, even with the right password", async () => {
    vi.useFakeTimers({ now: new Date("2026-01-01T00:01:00Z"), toFake: ["Date"] });
    const { POST } = await route();
    for (let i = 0; i < 5; i++) expect((await POST(login({ password: "nope" }))).status).toBe(401);

    const blocked = await POST(login({ password: PASSWORD }));
    expect(blocked.status).toBe(429);
    expect(blocked.headers.get("retry-after")).toBe(String(14 * 60));

    // Someone else is unaffected, and the block ends with the window.
    expect((await POST(login({ password: PASSWORD }, "203.0.113.8"))).status).toBe(200);
    vi.setSystemTime(new Date("2026-01-01T00:15:01Z"));
    expect((await POST(login({ password: PASSWORD }))).status).toBe(200);
    vi.useRealTimers();
  });

  it("lets the rate-limit counters expire", async () => {
    const { POST } = await route();
    await POST(login({ password: "nope" }));
    expect([...fakeRedis.ttl.values()]).toEqual([15 * 60 + 5]);
  });
});

describe("DELETE /api/admin/auth", () => {
  it("clears the cookie", async () => {
    const { DELETE } = await route();
    const res = await DELETE();
    expect(cookieOf(res)).toMatchObject({ value: "", maxAge: 0 });
  });
});

describe("the admin area", () => {
  const visit = async (path: string, init: { method?: string; headers?: Record<string, string> } = {}) => {
    const { middleware } = await import("@/middleware");
    return middleware(new NextRequest(`http://localhost:3000${path}`, init));
  };
  const session = async () => {
    const { createSessionToken } = await import("@/lib/token");
    return `${COOKIE}=${await createSessionToken(SECRET)}`;
  };

  it("sends visitors without a session to the login page", async () => {
    const res = await visit("/admin/lor");
    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toBe("http://localhost:3000/admin/login");
  });

  it("answers 401 on admin APIs without a session", async () => {
    expect((await visit("/api/admin/lor")).status).toBe(401);
    expect((await visit("/api/admin/lor", { headers: { cookie: `${COOKIE}=a.b` } })).status).toBe(401);
  });

  it("lets a signed-in admin through", async () => {
    const res = await visit("/api/admin/lor", { headers: { cookie: await session() } });
    expect(res.headers.get("x-middleware-next")).toBe("1");
  });

  it("refuses a change sent from another site", async () => {
    const res = await visit("/api/admin/lor", {
      method: "PUT",
      headers: { cookie: await session(), host: "localhost:3000", origin: "https://example.org" },
    });
    expect(res.status).toBe(403);
  });
});
