import { beforeEach, describe, expect, it, vi } from "vitest";
import type { LorSubmission } from "@/content/lor";
import { freshApp, REDIS_ENV } from "../helpers/setup";
import { fakeRedis } from "../helpers/fake-redis";
import { lorSubmission } from "../helpers/lor";

vi.mock("@upstash/redis", () => import("../helpers/fake-redis"));

const LEGACY = "data:lor-submissions";
const store = () => import("@/lib/lor-store");
const ids = (subs: LorSubmission[]) => subs.map((s) => s.id);

beforeEach(() => freshApp(REDIS_ENV));

describe("lor-store", () => {
  it("lists applications newest first", async () => {
    const { addLorSubmission, listLorSubmissions } = await store();
    await addLorSubmission(lorSubmission("b", { submittedAt: "2026-01-02T00:00:00Z" }));
    await addLorSubmission(lorSubmission("c", { submittedAt: "2026-01-03T00:00:00Z" }));
    await addLorSubmission(lorSubmission("a", { submittedAt: "2026-01-01T00:00:00Z" }));
    expect(ids(await listLorSubmissions())).toEqual(["c", "b", "a"]);
  });

  it("is empty before the first application", async () => {
    const { listLorSubmissions } = await store();
    expect(await listLorSubmissions()).toEqual([]);
  });

  it("reads long lists in full", async () => {
    const { addLorSubmission, listLorSubmissions } = await store();
    for (let i = 0; i < 205; i++) {
      await addLorSubmission(lorSubmission(`s${i}`, { submittedAt: new Date(i * 1000).toISOString() }));
    }
    const all = await listLorSubmissions();
    expect(all).toHaveLength(205);
    expect(all[0].id).toBe("s204");
  });

  it("changes the status and keeps notes that were not sent", async () => {
    const { addLorSubmission, updateLorSubmission, listLorSubmissions } = await store();
    await addLorSubmission(lorSubmission("a"));
    await updateLorSubmission("a", { status: "approved", notes: "Checked." });
    await updateLorSubmission("a", { status: "rejected" });
    expect(await listLorSubmissions()).toEqual([lorSubmission("a", { status: "rejected", notes: "Checked." })]);
  });

  it("reports an unknown application instead of creating it", async () => {
    const { updateLorSubmission, listLorSubmissions } = await store();
    await expect(updateLorSubmission("ghost", { status: "approved" })).rejects.toThrow("Not found");
    expect(await listLorSubmissions()).toEqual([]);
    expect(fakeRedis.strings.has("lor:sub:ghost")).toBe(false);
  });

  it("keeps both changes when two admins save at once", async () => {
    const { addLorSubmission, updateLorSubmission, listLorSubmissions } = await store();
    await addLorSubmission(lorSubmission("a"));
    await Promise.all([
      updateLorSubmission("a", { status: "approved", notes: "First." }),
      updateLorSubmission("a", { status: "approved" }),
    ]);
    expect((await listLorSubmissions())[0]).toMatchObject({ status: "approved", notes: "First." });
  });

  it("stays deleted when an update was already under way", async () => {
    const { addLorSubmission, updateLorSubmission, deleteLorSubmission } = await store();
    await addLorSubmission(lorSubmission("a"));
    fakeRedis.beforeCommand = async (name) => {
      if (name !== "eval") return;
      fakeRedis.beforeCommand = null;
      await deleteLorSubmission("a");
    };
    await expect(updateLorSubmission("a", { status: "approved" })).rejects.toThrow("Not found");
    expect(fakeRedis.strings.has("lor:sub:a")).toBe(false);
  });

  describe("with the old single-document list", () => {
    it("copies old applications across once and leaves the original alone", async () => {
      const old = [lorSubmission("old-2", { submittedAt: "2025-02-01T00:00:00Z" }), lorSubmission("old-1", { submittedAt: "2025-01-01T00:00:00Z" })];
      fakeRedis.put(LEGACY, old);
      const { listLorSubmissions, updateLorSubmission } = await store();
      expect(ids(await listLorSubmissions())).toEqual(["old-2", "old-1"]);

      await updateLorSubmission("old-1", { status: "approved" });
      expect((await listLorSubmissions())[1].status).toBe("approved");
      expect(fakeRedis.peek(LEGACY)).toEqual(old);
    });

    it("never overwrites an edited record with the old copy", async () => {
      fakeRedis.put(LEGACY, [lorSubmission("old-1")]);
      const { listLorSubmissions, updateLorSubmission } = await store();
      await updateLorSubmission("old-1", { status: "approved" });
      fakeRedis.put(LEGACY, [lorSubmission("old-2"), lorSubmission("old-1")]);
      const byId = Object.fromEntries((await listLorSubmissions()).map((s) => [s.id, s.status]));
      expect(byId).toEqual({ "old-1": "approved", "old-2": "pending" });
    });

    it("does not bring back a deleted application", async () => {
      fakeRedis.put(LEGACY, [lorSubmission("old-1")]);
      const { listLorSubmissions, deleteLorSubmission } = await store();
      await listLorSubmissions();
      await deleteLorSubmission("old-1");
      fakeRedis.put(LEGACY, [lorSubmission("old-2"), lorSubmission("old-1")]);
      expect(ids(await listLorSubmissions())).toEqual(["old-2"]);
    });
  });
});
