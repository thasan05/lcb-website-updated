import { describe, expect, it } from "vitest";
import { sanitizeHtml } from "@/lib/sanitize";

describe("sanitizeHtml", () => {
  it.each([
    ["plain text", "Meet us at 5 < 6 & later"],
    ["the editor's own markup", "<h3>Title</h3><ul><li><b>Bold</b> and <i>italic</i></li></ul><br>"],
    ["links", '<a href="https://example.com/a?b=1&amp;c=2" target="_blank" rel="noopener">link</a>'],
    ["site-relative links and mail links", '<a href="/forum">a</a><a href="mailto:hello@example.com">b</a>'],
    ["images", '<img src="https://res.cloudinary.com/x/y.jpg" alt="On stage">'],
    ["words that merely start with on", "<p>on time, once = one</p>"],
    ["text that mentions code", "<p>Type href=javascript:void(0) or onclick = go</p>"],
    ["an apostrophe or > inside an attribute", '<img src="/a.png" alt="It\'s 3 > 2">'],
    ["single-quoted and unquoted attributes", "<a href='/x' target=_blank>x</a>"],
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

  const HANDLER = /<[^>]*\son\w+\s*=/i;
  it.each([
    ["no space before the handler", '<img src="/a.png"onerror="x()">'],
    ["a slash instead of a space", '<img/onerror="x()"/src="/a.png">'],
    ["a line break inside the tag", '<img src="/a.png"\nonerror\n=\n"x()">'],
    ["an unquoted value", "<img onerror=x() src=/a.png>"],
    ["mixed case", '<IMG SRC="/a.png" OnErRoR="x()">'],
    ["a > in an earlier attribute", '<img alt=">" src="/a.png" onerror="x()">'],
  ])("removes a handler written with %s", (_name, html) => {
    const out = sanitizeHtml(html);
    expect(out).toMatch(/^<img/i);
    expect(out).toContain("/a.png");
    expect(out).not.toMatch(HANDLER);
    expect(out).not.toContain("x()");
  });

  it.each([
    "javascript:x()",
    "JavaScript:x()",
    " javascript:x()",
    "java\tscript:x()",
    "java\nscript:x()",
    "&#106;avascript:x()",
    "&#x6A;avascript:x()",
    "javascript&colon;x()",
    "java&Tab;script:x()",
    "\u0001javascript:x()",
    "vbscript:x()",
    "data:text/html,x",
    "blob:https://example.com/x",
  ])("removes the link %j and keeps its text", (href) => {
    expect(sanitizeHtml(`<a href="${href}" rel="nofollow">text</a>`)).toBe('<a rel="nofollow">text</a>');
    expect(sanitizeHtml(`<img src='${href}'>`)).toBe("<img>");
  });

  it("does not let removed pieces join into something new", () => {
    expect(sanitizeHtml("<scr<script>ipt>x()</scr</script>ipt>")).not.toMatch(/<\/?script/i);
    expect(sanitizeHtml("<<script>img src=/a.png onerror=x()>")).toBe("<img src=/a.png>");
    expect(sanitizeHtml('<a href onclick=x() ="javascript:x()">t</a>')).toBe("<a href>t</a>");
    const nested = "<scr".repeat(40) + "<script>" + "ipt>".repeat(40);
    expect(sanitizeHtml(nested)).not.toMatch(/<script/i);
  });

  it("does not leave a tag open for the page to close", () => {
    expect(sanitizeHtml("<p>Hi</p><img src=/a.png onerror=x() ")).toBe("<p>Hi</p>&lt;img src=/a.png onerror=x() ");
    expect(sanitizeHtml('<a title="<img src=/a.png onerror=x()>')).toBe(
      '&lt;a title="&lt;img src=/a.png onerror=x()>'
    );
  });

  it("stays fast on malformed input", () => {
    const start = Date.now();
    sanitizeHtml(`${"<a ".repeat(20_000)}x='>`);
    sanitizeHtml("<!--".repeat(20_000));
    sanitizeHtml(`${"<".repeat(20_000)}${"<script>".repeat(5_000)}`);
    expect(Date.now() - start).toBeLessThan(2_000);
  });

  it("does not let raw-text elements hide markup", () => {
    const out = sanitizeHtml('<xmp><a title="</xmp><img src=/a.png onerror=x()>"></a></xmp>');
    expect(out).toBe('<a title="</xmp><img src=/a.png onerror=x()>"></a>');
  });

  it("gives the same answer when run twice", () => {
    for (const html of ['<img src="/a.png"onerror="x()">', "<<b>i>", "a<b", "<!--x-->y", "<p onclick=1 class=c>z</p>"]) {
      const once = sanitizeHtml(html);
      expect(sanitizeHtml(once)).toBe(once);
    }
  });

  it.each(["a<!--><b>x</b>-->b", "a<!-- x --!>b", "a<!doctype html>b", "a<?xml?>b", "a<!-- never closed"])(
    "removes the comment in %j",
    (html) => {
      expect(sanitizeHtml(html)).not.toMatch(/<[!?]/);
    }
  );

  it("removes comments", () => {
    expect(sanitizeHtml("a<!-- <b>hidden</b> -->b")).toBe("ab");
  });

  it("returns an empty string for anything that isn't text", () => {
    expect(sanitizeHtml(undefined as unknown as string)).toBe("");
    expect(sanitizeHtml(5 as unknown as string)).toBe("");
  });
});
