import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import type { LorSubmission } from "@/content/lor";
import { freshApp, REDIS_ENV } from "../helpers/setup";
import { fakeRedis } from "../helpers/fake-redis";
import { lorAnswers, lorConfig } from "../helpers/lor";

vi.mock("@upstash/redis", () => import("../helpers/fake-redis"));
// after() needs a live request; the notification email is not under test.
vi.mock("next/server", async (original) => ({
  ...(await original<typeof import("next/server")>()),
  after: vi.fn(),
}));

const route = () => import("@/app/api/lor/submit/route");

function submit(body: unknown, headers: Record<string, string> = {}) {
  return new NextRequest("http://localhost:3000/api/lor/submit", {
    method: "POST",
    headers: { "x-vercel-forwarded-for": "203.0.113.7", ...headers },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

const saved = () => (fakeRedis.zsets.get("lor:subs")?.size ?? 0);

beforeEach(() => {
  freshApp(REDIS_ENV);
  fakeRedis.put("data:lor-config", lorConfig);
});

describe("POST /api/lor/submit", () => {
  it("stores a valid application as pending", async () => {
    const { POST } = await route();
    const res = await POST(submit({ answers: lorAnswers }));
    expect(res.status).toBe(200);
    const { id } = (await res.json()) as { id: string };
    expect(fakeRedis.peek<LorSubmission>(`lor:sub:${id}`)).toMatchObject({
      id,
      status: "pending",
      answers: lorAnswers,
    });
  });

  it("refuses applications while closed, with the admin's message", async () => {
    fakeRedis.put("data:lor-config", { ...lorConfig, open: false });
    const { POST } = await route();
    const res = await POST(submit({ answers: lorAnswers }));
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: lorConfig.closedMessage });
    expect(saved()).toBe(0);
  });

  it("names every missing required field", async () => {
    const { POST } = await route();
    const res = await POST(submit({ answers: { ...lorAnswers, "full-name": "   ", contribution: undefined } }));
    expect(res.status).toBe(400);
    expect(((await res.json()) as { error: string }).error).toBe(
      "Required fields missing: Full Name, Your Contributions to LCB"
    );
    expect(saved()).toBe(0);
  });

  it("does not require optional fields and drops unknown ones", async () => {
    const { POST } = await route();
    const res = await POST(submit({ answers: { ...lorAnswers, status: "approved", notes: "x" } }));
    const { id } = (await res.json()) as { id: string };
    expect(fakeRedis.peek<LorSubmission>(`lor:sub:${id}`)!.answers).toEqual(lorAnswers);
  });

  it.each(["not-an-email", "a@b", "a b@example.com", `${"a".repeat(250)}@example.com`])(
    "refuses the email %j",
    async (email) => {
      const { POST } = await route();
      expect((await POST(submit({ answers: { ...lorAnswers, email } }))).status).toBe(400);
      expect(saved()).toBe(0);
    }
  );

  it("caps each answer at 2,000 characters", async () => {
    const { POST } = await route();
    expect((await POST(submit({ answers: { ...lorAnswers, contribution: "x".repeat(2000) } }))).status).toBe(200);
    expect((await POST(submit({ answers: { ...lorAnswers, contribution: "x".repeat(2001) } }))).status).toBe(400);
  });

  it("refuses an oversized body, whether or not it admits its size", async () => {
    const { POST } = await route();
    const huge = JSON.stringify({ answers: { ...lorAnswers, extra: "x".repeat(33 * 1024) } });
    expect((await POST(submit(huge))).status).toBe(413);
    expect((await POST(submit({ answers: lorAnswers }, { "content-length": "999999" }))).status).toBe(413);
  });

  it.each([["not JSON", "{"], ["null", "null"], ["no answers", {}], ["null answers", { answers: null }]])(
    "answers 400 to %s",
    async (_name, body) => {
      const { POST } = await route();
      expect((await POST(submit(body))).status).toBe(400);
    }
  );

  it("says the fault is ours, and logs it, when storage is down", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    fakeRedis.down = true;
    const { POST } = await route();
    const res = await POST(submit({ answers: lorAnswers }));
    expect(res.status).toBe(503);
    expect(((await res.json()) as { error: string }).error).toMatch(/could not save/i);
    expect(log).toHaveBeenCalled();
  });

  it("allows three applications per address per hour", async () => {
    vi.useFakeTimers({ now: new Date("2026-01-01T00:10:00Z"), toFake: ["Date"] });
    const { POST } = await route();
    for (let i = 0; i < 3; i++) expect((await POST(submit({ answers: lorAnswers }))).status).toBe(200);
    const blocked = await POST(submit({ answers: lorAnswers }));
    expect(blocked.status).toBe(429);
    expect(blocked.headers.get("retry-after")).toBe(String(50 * 60));
    expect(saved()).toBe(3);

    const other = await POST(submit({ answers: lorAnswers }, { "x-vercel-forwarded-for": "203.0.113.8" }));
    expect(other.status).toBe(200);
    vi.useRealTimers();
  });
});
