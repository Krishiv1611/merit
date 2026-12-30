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

/** The same, for tests and for code that runs here. */
export const readPage = (html: string): Page | null => (new Function(`return ${READ_PAGE}`)() as (html: string) => Page | null)(html);

/**
 * The source of the function that sends one request inside Produck: `(produck,
 * request, slot, given, readPage) => raw`. It follows a page's redirect only when
 * that leads to the same name, and turns the page into its facts.
 */
export const SEND_PAGE = String.raw`async (produck, request, slot, given, readPage) => {
  const plain = (v) => v.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  const [, name, kind] = /^([^]*?)(?: \(([^)]+)\))?$/.exec(given);
  let r, hops = 0;
  for (;;) {
    r = await produck.call(request);
    const to = slot && [301, 302, 303, 307, 308].includes(r.status) && r.headers && r.headers.location;
    if (!to) break;
    const next = hops++ < 2 && to.split("?")[0].split("/").map((s) => { try { return decodeURIComponent(s); } catch { return s; } }).find((s) => plain(s) === plain(name) || plain(s).startsWith(plain(name) + " "));
    if (!next) return { status: 404 };
    request.path_params[slot] = next;
  }
  const wait = r.status === 429 && r.headers ? Number(r.headers["retry-after"]) || undefined : undefined;
  let body = r.body, several = false;
  if (r.status === 200 && readPage && typeof body === "string" && /<[a-z!]/i.test(body.slice(0, 500))) {
    const page = readPage(body);
    several = !page && /\brefers? to\b/i.test(body.slice(0, 20000));
    // "Beat (company)" that ends up at a record label is something else.
    const other = page && hops && kind && !plain(page.text[0] || "").split(" ").includes(plain(kind));
    if (!several && (!page || other)) return { status: 404 };
    body = several ? { type: "disambiguation" } : page;
  }
  return { status: r.status, error: r.error, body, body_truncated: r.body_truncated, wait, several };
}`;
