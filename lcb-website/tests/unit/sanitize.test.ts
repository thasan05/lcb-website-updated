import { describe, expect, it } from "vitest";
import { sanitizeHtml } from "@/lib/sanitize";

describe("sanitizeHtml", () => {
  it.each([
    ["plain text", "Meet us at 5 < 6 & later"],
    ["the editor's own markup", "<h3>Title</h3><ul><li><b>Bold</b> and <i>italic</i></li></ul><br>"],
    ["links", '<a href="https://example.com/a?b=1&amp;c=2" target="_blank" rel="noopener">link</a>'],
    ["site-relative links and mail links", '<a href="/forum">a</a><a href="mailto:hello@example.com">b</a>'],
    ["images", '<img src="https://res.cloudinary.com/x/y.jpg" alt="On stage">'],
    ["Bangla text", "<p>বাংলা লেখা</p>"],
  ])("leaves %s unchanged", (_name, html) => {
    expect(sanitizeHtml(html)).toBe(html);
  });

  it.each(["script", "iframe", "object", "embed", "form", "style", "svg", "math", "base", "meta"])(
    "removes <%s> tags",
    (tag) => {
      const out = sanitizeHtml(`<p>a</p><${tag} src="https://example.com">b</${tag}><${tag.toUpperCase()}/>`);
      expect(out).toBe("<p>a</p>b");
    }
  );

  it("removes event handlers and keeps the rest of the tag", () => {
    expect(sanitizeHtml('<img src="https://example.com/a.png" onerror="x()" alt="A">')).toBe(
      '<img src="https://example.com/a.png" alt="A">'
    );
  });

  it("removes comments", () => {
    expect(sanitizeHtml("a<!-- <b>hidden</b> -->b")).toBe("ab");
  });

  it("returns an empty string for anything that isn't text", () => {
    expect(sanitizeHtml(undefined as unknown as string)).toBe("");
    expect(sanitizeHtml(5 as unknown as string)).toBe("");
  });
});
