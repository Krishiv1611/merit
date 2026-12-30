/**
 * What counts as a second source. Mentioning a value proves nothing: "opened a
 * shop in Nairobi" is not a headquarters. A source counts only from a place in
 * its replies that gave the right answer for every row the user knows.
 */
import { leaves, type Lesson } from "./learn";
import { canonical, isCountry, isShrug, matches, mentions } from "./value";

export type Place = { path: string[] };
export type Said = { says: "same" | "other"; words: string; answer: string };

/** A text this short that never repeats the thing's name describes it: "City in France". */
const SHORT = 80;
const ROWS = 3;
const ADDRESS = /^(https?:)?\/\/|^www\.|\.(jpe?g|png|svg|gif|webp|pdf)(\?|$)/i;

/** What a short text ends with: "Metropolis in Kerala, India" ends with India. */
export function tail(text: string): string {
  const last = [...text.matchAll(/, | in | of /g)].at(-1);
  return (last ? text.slice(last.index + last[0].length) : text).trim().replace(/[.;]$/, "").replace(/^the\s+/i, "");
}

/** "Western Australia" is Australia. "Equatorial Guinea" is not Guinea, and neither is Northern Ireland Ireland. */
export function samePlaceName(answer: string, value: string): boolean {
  const [a, v] = [canonical(answer.replace(/^the\s+/i, "")), canonical(value)];
  if (a === v) return a !== "";
  return isCountry(v) && !isCountry(a) && a !== "northern ireland" && new RegExp(`^(north|south|east|west|central|northern|southern|eastern|western|north ?eastern|north ?western|south ?eastern|south ?western) ${v}$`).test(a);
}

const words = (v: string) => v.replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase().split(/[^a-z]+/).filter((w) => w.length > 2);
/** "headquartersAddress" and "timezone" are about "Headquarters city" and "Time zone". */
const about = (path: string[], column: string) => {
  const wanted = words(column);
  return path.some((key) => words(key).some((w) => wanted.includes(w)) || key.toLowerCase() === wanted.join(""));
};

const at = (path: string[], body: unknown) => path.reduce<unknown>((v, key) => (v && typeof v === "object" && Object.hasOwn(v, key) ? (v as Record<string, unknown>)[key] : undefined), body);
const textAt = (path: string[], body: unknown): string | null => {
  const v = at(path, body);
  const text = typeof v === "string" ? v.trim() : typeof v === "number" ? String(v) : "";
  return text && text.length <= 200 && !ADDRESS.test(text) && !isShrug(text) ? text : null;
};
const agrees = (text: string, value: string) => matches(text, value) || matches(tail(text), value) || samePlaceName(tail(text), value);

/** The one place where this source gave the known answer for every row, or null. */
export function learnPlace(lessons: Lesson[], column: string): Place | null {
  if (new Set(lessons.map((l) => canonical(l.input))).size < ROWS || new Set(lessons.map((l) => canonical(l.known))).size < 2) return null;
  const holds = (path: string[]) =>
    lessons.every(({ input, known, also = [], body }) => {
      const text = textAt(path, body);
      if (!text || ![known, ...also].some((k) => agrees(text, k))) return false;
      return about(path, column) || (text.length <= SHORT && !mentions(text, input));
    });
  for (const [path] of leaves(lessons[0]!.body)) if (!path.some((k) => /^[1-9]\d*$/.test(k)) && holds(path)) return { path };
  return null;
}

/** What the source answers there. It is read first and compared second. */
export function askPlace(place: Place, body: unknown, value: string): Said | null {
  const text = textAt(place.path, body);
  if (!text) return null;
  const same = agrees(text, value);
  return { says: same ? "same" : "other", words: text, answer: same ? value : tail(text) };
}

/** A page that lists what a name can mean says nothing about any one of them. */
export function severalMeanings(body: unknown): boolean {
  for (const [, v] of leaves(body)) if (typeof v === "string" && (v === "disambiguation" || /\b(may|can|most commonly) (also )?refers? to\b|referred to by the same term/i.test(v.slice(0, 400)))) return true;
  return false;
}

/** The page a value came from, so that two services quoting it count once. */
export function pageOf(body: unknown, path: string[]): string | undefined {
  for (let n = path.length - 1; n >= 0; n--) {
    const near = at(path.slice(0, n), body);
    if (!near || typeof near !== "object" || Array.isArray(near)) continue;
    for (const key of ["url", "link", "href", "permalink"]) {
      const v = (near as Record<string, unknown>)[key];
      const m = typeof v === "string" ? /^https?:\/\/(?:www\.)?([^?#]+?)\/*(?:[?#].*)?$/.exec(v) : null;
      if (m) return m[1]!.toLowerCase();
    }
  }
}
