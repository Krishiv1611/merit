/** What an agent takes away: the winner as a function for Produck's `execute`, or as a file for any project. */
import { READ_PAGE, SEND_PAGE } from "./page";
import { pageSlot, SLOT, SLOT_JOINED } from "./plan";
import type { Passed } from "./types";

const js = (v: unknown) => JSON.stringify(v, null, 1).replace(/\n\s*/g, " ");
const line = (v: string) => v.replace(/[\r\n]+|\*\//g, " ").slice(0, 80);

/** A complete `async (input) => value`. It gives null when there is no answer, and never a guess. */
export function callFor({ ask, rules, want, of, gives }: Passed): string {
  const slot = pageSlot(ask.template);
  return String.raw`async (input) => {
  // ${line(want)} of a ${line(of)}, from ${line(ask.name)}. Found and tested by Merit on answers you knew.
  const template = ${js(ask.template)};
  const rules = ${js(rules)};
  const slot = ${js(slot)}, readPage = ${slot ? READ_PAGE : "null"};
  const send = ${SEND_PAGE};
  const fill = (v, name) => typeof v === "string" ? v.split(${js(SLOT)}).join(name).split(${js(SLOT_JOINED)}).join(name.trim().replace(/\s+/g, "_")) : Array.isArray(v) ? v.map((x) => fill(x, name)) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, k === "route_id" ? x : fill(x, name)])) : v;
  const shrug = /^(unknown|n\/?a|none|null|undefined|unspecified|[-–—?.]+|not (known|found|available|specified|stated|applicable|provided|disclosed))\.?$/i;
  const tidy = (v) => {
    if (${js(gives)} === "website") { const h = v.trim().toLowerCase().replace(/^[a-z][a-z0-9+.-]*:\/\//, "").split(/[/?#:\s]/)[0].replace(/^www\./, ""); return /^[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z][a-z0-9-]+$/.test(h) ? h : null; }
    if (${js(gives)} === "number") { const m = /^[^\d\s.,-]{0,3}\s?(-?\d[\d,]*(?:\.\d+)?)\s?(?:%|[A-Za-z]{3})?$/.exec(v.trim()); if (!m) return null; const n = Number(m[1].replaceAll(",", "")); return String(Math.abs(n) >= 1 ? Math.round(n * 100) / 100 : n); }
    return v.length <= 80 && !shrug.test(v.trim()) ? v : null;
  };
  const plain = (v) => String(v).normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  const read = (rule, body, name) => {
    let at = body;
    for (const key of rule.path) {
      if (!at || typeof at !== "object") return null;
      at = at[key === "{input}" ? Object.keys(at).find((k) => k.toLowerCase() === name.toLowerCase()) : key];
    }
    if (at === null || at === undefined || typeof at === "object" || typeof at === "boolean") return null;
    let text = String(at).trim();
    if (rule.label) { const m = text.split("\n").map((l) => /^[^\p{L}\n]*(\p{L}[\p{L} ]{1,28}):[ \t]*(\S.*)$/u.exec(l)).find((m) => m && m[1] === rule.label); text = m ? m[2] : ""; }
    if (rule.year) text = (/\b(1[5-9]\d\d|20\d\d|2100)\b/.exec(text) || [""])[0];
    else if (rule.first) text = text.split(",")[0];
    text = text.trim();
    return text && !shrug.test(text) && !(rule.words && /\d/.test(text)) && !(rule.fresh && plain(text) === plain(name)) ? text : null;
  };
  // A search can answer from pages about something else, so one of them has to name the thing.
  const names = (v, name) => typeof v === "string" ? plain(v).includes(plain(name)) : !!v && typeof v === "object" && Object.entries(v).some(([k, x]) => !/^(query|request|input|answer)$/i.test(k) && names(x, name));
  const ask = async (name) => {
    const r = await send(produck, fill(template, name), slot, name, readPage).catch(() => ({}));
    if (r.error || r.status !== 200 || r.body_truncated || !r.body || typeof r.body !== "object" || (slot && r.body.type === "disambiguation")) return null;
    if (template.body && !names(r.body, name)) return null;
    for (const rule of rules) { const text = read(rule, r.body, name); if (text) return tidy(text); }
    return null;
  };
  const name = String(input).trim();
  if (!name) return null;
  return (await ask(name)) ?? (slot ? await ask(name + ${js(` (${of.toLowerCase()})`)}) : null);
}`;
}

/** A module for any project: Node 18 or newer, no packages, one key in the environment. */
export const fileFor = (passed: Passed): string => `// ${line(passed.want)} of a ${line(passed.of)}, from ${line(passed.ask.name)}, through Produck.
// Found and tested by Merit on answers you knew. Needs PRODUCK_API_KEY. No packages.
//   import { lookup } from "./lookup.mjs";
//   await lookup("something new"); // the answer, or null when there is none
const PRODUCK = process.env.PRODUCK_URL || "https://agentic.tryproduck.com/mcp";

/** Runs inside Produck. */
const CALL = ${JSON.stringify(callFor(passed))};

export async function lookup(input) {
  const key = process.env.PRODUCK_API_KEY;
  if (!key) throw new Error("Set PRODUCK_API_KEY first. A free key: https://agentic.tryproduck.com/quickstart");
  const response = await fetch(PRODUCK, {
    method: "POST",
    signal: AbortSignal.timeout(20000),
    headers: { authorization: \`Bearer \${key}\`, "content-type": "application/json", accept: "application/json, text/event-stream" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "execute", arguments: { code: \`async () => (\${CALL})(\${JSON.stringify(String(input))})\` } } }),
  }).catch(() => null);
  if (response && (response.status === 401 || response.status === 403)) throw new Error("Produck didn't accept PRODUCK_API_KEY.");
  const run = (await response?.json().catch(() => null))?.result?.structuredContent;
  return run && !run.error ? (run.result ?? null) : null;
}
`;
