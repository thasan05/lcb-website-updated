/**
 * HTML sanitizer for admin-authored rich text (articles, events, news).
 *
 * Plain JavaScript on purpose: the site imports it through ./sanitize.ts and
 * scripts/sanitize-stored-content.mjs runs it directly, so there is one copy.
 *
 * This is NOT a replacement for a full sanitizer like DOMPurify on untrusted
 * public input. All content here comes from authenticated admins. This is
 * defense-in-depth: if the admin account is ever compromised, arbitrary
 * script injection via stored content is still blocked.
 *
 * Text is never touched; only tags are read, attribute by attribute, following
 * the same rules a browser uses to split them.
 *
 * Strips:
 *   - the tags in BLOCKED_TAGS, and tags with malformed names (their text stays)
 *   - every on* event handler, srcdoc, and attributes with malformed names
 *   - links and sources that aren't http(s), mailto, tel or site-relative
 *   - HTML comments
 *
 * Keeps everything else exactly as written, including
 *   <b>, <i>, <strong>, <em>, <h3>, <ul>, <li>, <br>, <p>,
 *   <a href="https://...">, <img src="https://...">
 */

// Tags that must never appear in stored content. The last line changes how a
// browser reads whatever follows, which would let markup hide from this file.
const BLOCKED_TAGS = new Set(
  (
    "script iframe object embed form input button textarea select style link meta base applet " +
    "svg math template slot canvas video audio picture source track portal fencedframe " +
    "title xmp noembed noframes noscript plaintext frame frameset"
  ).split(" ")
);

const URL_ATTRS = new Set(["href", "src", "action", "formaction", "xlink:href", "poster", "background", "data", "ping"]);
const ALLOWED_SCHEMES = new Set(["http", "https", "mailto", "tel"]);

const MAX_PASSES = 10;

/** Undo the character references a browser would decode inside a URL's scheme. */
function decodeEntities(value) {
  const char = (code) => (code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : "");
  return value
    .replace(/&#x([0-9a-f]+);?/gi, (_, hex) => char(parseInt(hex, 16)))
    .replace(/&#(\d+);?/g, (_, dec) => char(parseInt(dec, 10)))
    .replace(/&(?:Tab|NewLine);/g, "")
    .replace(/&colon;/g, ":")
    .replace(/&amp;?/gi, "&");
}

function isSafeUrl(value) {
  // Browsers ignore control characters and whitespace around and inside a scheme.
  const url = decodeEntities(value).replace(/[\u0000-\u0020\u007f-\u009f]/g, "");
  const scheme = /^([^/?#:]*):/.exec(url);
  return !scheme || ALLOWED_SCHEMES.has(scheme[1].toLowerCase());
}

function isSafeAttribute(name, value) {
  if (!/^[a-z][\w:.-]*$/.test(name)) return false;
  if (name.startsWith("on") || name === "srcdoc") return false;
  return !URL_ATTRS.has(name) || isSafeUrl(value);
}

const SPACE = /[\t\n\f\r /]/; // "/" separates attributes just like a space does

/**
 * Read the tag that starts at `start` ("<" followed by a letter, or "</" and a
 * letter). Returns where it ends and what to put in its place, or null when it
 * is never closed.
 */
function readTag(html, start) {
  const closing = html[start + 1] === "/";
  let i = start + (closing ? 2 : 1);
  const nameStart = i;
  while (i < html.length && !SPACE.test(html[i]) && html[i] !== ">") i++;
  const rawTag = html.slice(nameStart, i);
  const tag = rawTag.toLowerCase();

  const kept = [];
  let dropped = false;
  while (i < html.length) {
    while (i < html.length && SPACE.test(html[i])) i++;
    if (html[i] === ">") {
      const end = i + 1;
      if (BLOCKED_TAGS.has(tag) || !/^[a-z][a-z0-9:-]*$/.test(tag)) return { end, out: "" };
      if (!dropped) return { end, out: html.slice(start, end) };
      const attrs = kept.map((a) => ` ${a}`).join("");
      return { end, out: `<${closing ? "/" : ""}${rawTag}${attrs}>` };
    }

    const attrStart = i;
    i++; // the first character belongs to the name, even "="
    while (i < html.length && !SPACE.test(html[i]) && html[i] !== "=" && html[i] !== ">") i++;
    const name = html.slice(attrStart, i).toLowerCase();
    let attrEnd = i;

    let j = i;
    while (j < html.length && /[\t\n\f\r ]/.test(html[j])) j++;
    let value = "";
    if (html[j] === "=") {
      j++;
      while (j < html.length && /[\t\n\f\r ]/.test(html[j])) j++;
      const quote = html[j];
      if (quote === '"' || quote === "'") {
        const close = html.indexOf(quote, j + 1);
        if (close === -1) return null;
        value = html.slice(j + 1, close);
        i = close + 1;
      } else {
        const valueStart = j;
        while (j < html.length && !/[\t\n\f\r >]/.test(html[j])) j++;
        value = html.slice(valueStart, j);
        i = j;
      }
      attrEnd = i;
    }

    if (isSafeAttribute(name, value)) kept.push(html.slice(attrStart, attrEnd));
    else dropped = true;
  }
  return null;
}

/** Where a comment starting at `start` ends, by the browser's rules. */
function commentEnd(html, start) {
  if (!html.startsWith("<!--", start)) {
    const close = html.indexOf(">", start); // <!doctype>, <?xml?>, </ junk>
    return close === -1 ? html.length : close + 1;
  }
  const close = /^<!--(?:-?>|[\s\S]*?--!?>)/.exec(html.slice(start));
  return close ? start + close[0].length : html.length;
}

function sanitizeOnce(html, escapeStray) {
  let out = "";
  let i = 0;
  while (i < html.length) {
    const lt = html.indexOf("<", i);
    if (lt === -1) return out + html.slice(i);
    out += html.slice(i, lt);

    const rest = html.slice(lt + 1, lt + 3);
    if (/^\/?[a-z]/i.test(rest)) {
      const tag = readTag(html, lt);
      if (tag) {
        out += tag.out;
        i = tag.end;
        continue;
      }
      // Never closed, so a browser reads everything after it as part of this tag
      // and the rest of the page would complete it. Show it all as text.
      return out + html.slice(lt).replace(/</g, "&lt;");
    } else if (/^[!?]/.test(rest) || /^\/[^>]/.test(rest)) {
      i = commentEnd(html, lt);
      continue;
    } else {
      out += escapeStray ? "&lt;" : "<"; // "5 < 6"
    }
    i = lt + 1;
  }
  return out;
}

/**
 * @param {string} html
 * @returns {string}
 */
export function sanitizeHtml(html) {
  if (typeof html !== "string") return "";
  let clean = html.replace(/\0/g, "");
  // Removing one tag can join the text around it into another, as in
  // <scr<script>ipt>, so repeat until nothing changes.
  for (let pass = 0; pass < MAX_PASSES; pass++) {
    const next = sanitizeOnce(clean, false);
    if (next === clean) return clean;
    clean = next;
  }
  // Still changing: escape stray "<" so no further tag can form.
  return sanitizeOnce(clean, true);
}
