import { describe, expect, it, vi, afterEach } from "vitest";
import { createSessionToken, verifySessionToken } from "@/lib/token";

const SECRET = "unit-test-secret";

afterEach(() => vi.useRealTimers());

describe("session tokens", () => {
  it("accepts a token it signed", async () => {
    expect(await verifySessionToken(await createSessionToken(SECRET), SECRET)).toBe(true);
  });

  it("rejects a token signed with another secret", async () => {
    expect(await verifySessionToken(await createSessionToken("other"), SECRET)).toBe(false);
  });

  it("rejects a token once it has expired", async () => {
    vi.useFakeTimers({ now: new Date("2026-01-01T00:00:00Z") });
    const token = await createSessionToken(SECRET, 60_000);
    vi.setSystemTime(new Date("2026-01-01T00:00:59Z"));
    expect(await verifySessionToken(token, SECRET)).toBe(true);
    vi.setSystemTime(new Date("2026-01-01T00:01:01Z"));
    expect(await verifySessionToken(token, SECRET)).toBe(false);
  });

  it("rejects a payload edited after signing", async () => {
    const [, sig] = (await createSessionToken(SECRET, 1)).split(".");
    const forged = btoa(JSON.stringify({ exp: Date.now() + 1e9, jti: "x" }));
    expect(await verifySessionToken(`${forged}.${sig}`, SECRET)).toBe(false);
  });

  it("rejects an altered or shortened signature", async () => {
    const token = await createSessionToken(SECRET);
    const last = token.at(-1) === "0" ? "1" : "0";
    expect(await verifySessionToken(token.slice(0, -1) + last, SECRET)).toBe(false);
    expect(await verifySessionToken(token.slice(0, -2), SECRET)).toBe(false);
  });

  it.each(["", ".", "abc", "a.b", "not base64!.00"])("rejects malformed input %j", async (token) => {
    expect(await verifySessionToken(token, SECRET)).toBe(false);
  });

  it("gives every login a different token", async () => {
    expect(await createSessionToken(SECRET)).not.toBe(await createSessionToken(SECRET));
  });
});
