/**
 * Reads a web page into plain facts: every table row with a label becomes
 * "Label: value". The same source runs here and inside Produck, so a page of a
 * megabyte is read there and only its facts travel. No site is known to it.
 */
export type Page = { title: string; facts: Record<string, string>; text: string[] };

/** The source of a function `(html) => Page | null`. Null means there is nothing to read, or the page lists meanings. */
export const READ_PAGE = String.raw`(html) => {
  if (!/<(html|body|table|p|title)[\s>]/i.test(html)) return null;
  const named = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", ndash: "–", mdash: "—", middot: "·" };
  const words = (h) => h
    .replace(/<(style|script|sup)\b[\s\S]*?<\/\1>/gi, "")
    .replace(/<(\w+)\b[^>]*display:\s*none[^>]*>[\s\S]*?<\/\1>/gi, "")
    .replace(/<br[^>]*>|<\/(li|div|p)>/gi, ", ").replace(/<[^>]*>/g, "")
    .replace(/&(#x?[\da-f]+|\w+);/gi, (all, e) => e[0] !== "#" ? (named[e.toLowerCase()] ?? all) : String.fromCodePoint(/x/i.test(e[1]) ? parseInt(e.slice(2), 16) : Number(e.slice(1))))
    .replace(/\s+/g, " ").replace(/(\s*,)+/g, ",").replace(/^[,\s]+|[,\s]+$/g, "");
  const facts = {};
  let rows = 0;
  for (const chunk of html.split(/<tr\b/i).slice(1)) {
    const m = /^[^>]*>\s*<th\b[^>]*>([\s\S]*?)<\/th>\s*<td\b[^>]*>([\s\S]*?)<\/td>/i.exec(chunk);
    if (!m) continue;
    const label = words(m[1]), value = words(m[2]);
    if (!label || label.length > 40 || !value || label in facts) continue;
    facts[label] = value.slice(0, 200);
    if (++rows >= 80) break;
  }
  const text = [...html.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi)].map((m) => words(m[1])).filter((p) => p.length >= 60).slice(0, 2).map((p) => p.slice(0, 600));
  // A page about one thing has facts. One that only lists meanings doesn't.
  if (!rows && (!text.length || /\b(may|can|most commonly)( also)? refers? to\b/i.test(words(html.slice(0, 20000))))) return null;
  return { title: words((/<title[^>]*>([\s\S]*?)<\/title>/i.exec(html) || ["", ""])[1]), facts, text };
}`;

export const readPage = new Function(`return ${READ_PAGE}`)() as (html: string) => Page | null;
