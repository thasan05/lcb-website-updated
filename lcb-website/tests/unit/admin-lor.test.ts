import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import type { LorSubmission } from "@/content/lor";
import { freshApp, REDIS_ENV } from "../helpers/setup";
import { fakeRedis } from "../helpers/fake-redis";
import { lorConfig, lorSubmission } from "../helpers/lor";

vi.mock("@upstash/redis", () => import("../helpers/fake-redis"));

const route = () => import("@/app/api/admin/lor/route");
const put = (body: unknown) =>
  new NextRequest("http://localhost:3000/api/admin/lor", { method: "PUT", body: JSON.stringify(body) });

beforeEach(async () => {
  freshApp(REDIS_ENV);
  fakeRedis.put("data:lor-config", lorConfig);
  const { addLorSubmission } = await import("@/lib/lor-store");
  await addLorSubmission(lorSubmission("a", { notes: "Checked with the campus team." }));
});

describe("PUT /api/admin/lor submission-status", () => {
  const stored = () => fakeRedis.peek<LorSubmission>("lor:sub:a")!;

  it("keeps saved notes when only the status changes", async () => {
    const { PUT } = await route();
    expect((await PUT(put({ type: "submission-status", id: "a", status: "approved" }))).status).toBe(200);
    expect(stored()).toMatchObject({ status: "approved", notes: "Checked with the campus team." });
  });

  it("clears notes when an admin empties them", async () => {
    const { PUT } = await route();
    await PUT(put({ type: "submission-status", id: "a", status: "pending", notes: "" }));
    expect(stored().notes).toBe("");
  });

  it("refuses an unknown status or application", async () => {
    const { PUT } = await route();
    expect((await PUT(put({ type: "submission-status", id: "a", status: "signed" }))).status).toBe(400);
    expect((await PUT(put({ type: "submission-status", id: "ghost", status: "approved" }))).status).toBe(404);
    expect(stored().status).toBe("pending");
  });
});
