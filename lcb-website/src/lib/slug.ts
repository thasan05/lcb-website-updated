/**
 * The id a new news item or event gets, which is also its web address.
 *
 * Only a-z and 0-9 survive, so a Bangla title can shrink to one stray letter
 * ("/news/f"), and two of them can end up the same. Whenever letters were
 * dropped, or too little is left to mean anything, a timestamp keeps it unique.
 */
export function idFromTitle(title: string, prefix: string): string {
  const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
  if (slug.length < 3) return `${prefix}-${Date.now()}`;
  const lettersDropped = /\p{L}/u.test(title.replace(/[a-z]/gi, ""));
  return lettersDropped ? `${slug}-${Date.now()}` : slug;
}
