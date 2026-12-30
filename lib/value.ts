/** Comparing and tidying values: websites, numbers and names of things. */
export type Kind = "website" | "number" | "text";

const NUMBER = /^[^\d\s.,-]{0,3}\s?(-?\d[\d,]*(?:\.\d+)?)\s?(?:%|[A-Za-z]{3})?$/;

export function toNumber(v: unknown): number | null {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  const m = typeof v === "string" ? NUMBER.exec(v.trim()) : null;
  return m ? Number(m[1]!.replaceAll(",", "")) : null;
}

/** "https://www.Postman.com/about" -> "postman.com" */
export function hostOf(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const h = v.trim().toLowerCase().replace(/^[a-z][a-z0-9+.-]*:\/\//, "").split(/[/?#:\s]/)[0]!.replace(/^www\./, "");
  return /^[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z][a-z0-9-]+$/.test(h) ? h : null;
}

/** Lower case, no accents or punctuation, single spaces. */
export const plain = (v: string) =>
  v.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

export function kindOf(v: string): Kind {
  if (toNumber(v) !== null) return "number";
  return hostOf(v) && !v.trim().includes(" ") ? "website" : "text";
}

const COUNTRIES = new Intl.DisplayNames(["en"], { type: "region" });
/** Short names people write for a country that aren't its two-letter code. */
const SHORT: Record<string, string[]> = { "united states": ["US", "USA", "U.S.", "U.S.A."], "united kingdom": ["UK", "U.K."], "united arab emirates": ["UAE"] };

let countries: Set<string> | undefined;
/** Whether a name, in `canonical` form, is a country or territory of its own. */
export function isCountry(name: string): boolean {
  if (!countries) {
    countries = new Set();
    const letters = [..."ABCDEFGHIJKLMNOPQRSTUVWXYZ"];
    for (const a of letters) for (const b of letters) { const v = COUNTRIES.of(a + b); if (v && v !== a + b) countries.add(plain(v)); }
  }
  return countries.has(name);
}

/** Like `plain`, but "US", "USA" and "United States of America" all become "united states". */
export function canonical(v: string): string {
  const text = v.trim();
  for (const [name, shorts] of Object.entries(SHORT)) if (shorts.includes(text)) return name;
  return plain(text).replace(/^united states of america$/, "united states");
}

const isYear = (n: number) => Number.isInteger(n) && n >= 1500 && n <= 2100;

/** With `exact`, "US" is not "United States". */
export function matches(got: unknown, known: string, exact = false): boolean {
  if (got === null || got === undefined || typeof got === "object" || typeof got === "boolean") return false;
  const kind = kindOf(known);
  if (kind === "number") {
    const a = toNumber(got);
    const b = toNumber(known)!;
    // Rates move while you type, so 1% is allowed. Years must be exact.
    return a !== null && (isYear(b) ? a === b : Math.abs(a - b) <= Math.abs(b) * 0.01);
  }
  if (kind === "website") return hostOf(got) === hostOf(known);
  const tidied = exact ? plain : canonical;
  const text = tidied(String(got));
  return text !== "" && text === tidied(known);
}

/** What services write when they don't know. None of it is an answer. */
export const isShrug = (v: string) => /^(unknown|n\/?a|none|null|undefined|unspecified|[-–—?.]+|not (known|found|available|specified|stated|applicable|provided|disclosed))\.?$/i.test(v.trim());

/** The value as it goes in the table, or null when it isn't the same kind of thing as the user's own answers. */
export function tidy(value: string, kind: Kind): string | null {
  if (kind === "website") return hostOf(value);
  if (kind === "number") {
    const n = toNumber(value);
    return n === null ? null : String(Math.abs(n) >= 1 ? Math.round(n * 100) / 100 : n);
  }
  return value.length <= 80 && !isShrug(value) ? value : null;
}

/** Whether a piece of text states the value, as whole words, so "Indian" does not count as "India". */
export function mentions(text: string, value: string): boolean {
  const kind = kindOf(value);
  if (kind === "website") {
    const host = hostOf(value)!.replaceAll(".", "\\.");
    return new RegExp(`(^|[^a-z0-9-])(www\\.)?${host}($|[^a-z0-9.-]|\\.(\\s|$))`, "i").test(text);
  }
  if (kind === "number") return (text.match(/-?\d[\d,]*(?:\.\d+)?/g) ?? []).some((n) => matches(n, value));
  if (` ${plain(text)} `.includes(` ${plain(value)} `)) return true;
  // Capitals only: "Tell us more" is not about a country.
  return (SHORT[canonical(value)] ?? []).some((short) => new RegExp(`(^|[^\\p{L}.])${short.replaceAll(".", "\\.")}(?![\\p{L}])`, "u").test(text));
}
