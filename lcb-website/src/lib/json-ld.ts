/**
 * Serialize JSON-LD for `dangerouslySetInnerHTML`. Escaping `<` stops admin-
 * controlled text such as "</script>" from closing the script tag early.
 */
export function jsonLdHtml(data: unknown): { __html: string } {
  return { __html: JSON.stringify(data).replace(/</g, "\\u003c") };
}
