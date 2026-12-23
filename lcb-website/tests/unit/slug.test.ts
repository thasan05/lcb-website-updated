import { describe, expect, it } from "vitest";
import { idFromTitle } from "@/lib/slug";

describe("idFromTitle", () => {
  it("turns an English title into a readable address", () => {
    expect(idFromTitle("LCB – 2nd Town Hall, Completed!", "news")).toBe("lcb-2nd-town-hall-completed");
  });

  it("never leaves a stray letter as the whole address", () => {
    expect(idFromTitle("টাউন হল f", "news")).toMatch(/^news-\d{13}$/);
    expect(idFromTitle("টাউন হল", "event")).toMatch(/^event-\d{13}$/);
  });

  it("keeps titles that lost letters apart", () => {
    expect(idFromTitle("LCB টাউন হল", "news")).toMatch(/^lcb-\d{13}$/);
  });
});
