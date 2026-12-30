/** Works out what to send a route from its own description. Nothing here knows any service. */
export type Param = { name: string; in: "query" | "path" | "body"; required: boolean; type?: string; example?: string; choices?: boolean; /** Its description asks for underscores instead of spaces. */ joined?: boolean };
export type Route = { id: string; method: string; params: Param[] };
export type Json = string | number | boolean | null | Json[] | { [key: string]: Json };
export type Template = { route_id: string; query?: Record<string, string>; path_params?: Record<string, string>; body?: Record<string, Json> };

export const SLOT = "{input}";
/** The same, with underscores for spaces. A route that wants its names so is looking up a page by its title. */
export const SLOT_JOINED = "{input_}";
/** The parameter that holds a page's title, or null when this route doesn't look up pages. */
export const pageSlot = (template: Template): string | null => Object.entries(template.path_params ?? {}).find(([, v]) => v === SLOT_JOINED)?.[0] ?? null;
/** A whole page holds more than its summary. "html" is the name of the format, not of a service. */
export const isWhole = (routeId: string): boolean => /\bhtml\b/.test(routeId);
export const isPage = (template: Template): boolean => pageSlot(template) !== null;

/** "filter[entity.legalName]" -> ["filter", "entity", "legal", "name"] */
const words = (name: string) => name.replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase().split(/[^a-z]+/).filter(Boolean);

/** What a field's last word says it holds, best first. A word limits which values may go in it. */
const CODE = /^[A-Z]{3}$/;
const HOLDS: [string, RegExp][] = [
  ["base", CODE],
  ["symbol", /^[A-Z0-9][A-Z0-9./-]{0,7}$/],
  ["symbols", /^[A-Z0-9][A-Z0-9./-]{0,7}$/],
  ["ticker", /^[A-Z0-9][A-Z0-9./-]{0,7}$/],
  ["name", /./],
  ["title", /./],
  ["city", /./],
  ["company", /./],
  ["query", /./],
  ["q", /./],
  ["search", /./],
  ["text", /./],
  ["fulltext", /./],
  ["code", CODE],
];

/** A field where a search can be told what its answer should look like. */
const SHAPE = /^(output|response|result|answer|json)_?schema$/i;
/** Produck signs in for us, so a key is never ours to send. */
const KEY = /^(api_?key|access_?token|token)$/i;

function fit(p: Param, inputs: string[]): number {
  if (p.choices || (p.type && p.type !== "string")) return -1;
  const last = words(p.name).at(-1);
  return HOLDS.findIndex(([word, accepts]) => word === last && inputs.every((v) => accepts.test(v)));
}

/**
 * A template with SLOT where each row's value goes, or null when Merit can't tell what to send.
 * With `shape`, a search that can write one short answer is asked for that as well.
 */
export function planFor({ id, method, params }: Route, column: string, inputs: string[], shape = true): Template | null {
  const best = (list: Param[]) =>
    list.map((p) => ({ p, rank: fit(p, inputs) })).filter((x) => x.rank >= 0).sort((a, b) => a.rank - b.rank || a.p.name.length - b.p.name.length)[0]?.p;
  const required = params.filter((p) => p.required && !KEY.test(p.name));
  const main = best(required) ?? best(params.filter((p) => !p.required));
  if (!main) return null;

  const template: Template = { route_id: id };
  const put = (p: Param, value: string) => ((template[p.in === "path" ? "path_params" : p.in] ??= {})[p.name] = value);
  const asksInWords = method === "POST" && main.in === "body";
  const form = asksInWords ? params.find((p) => p.in === "body" && SHAPE.test(p.name)) : undefined;
  // A search box posted to a service takes a question; a lookup takes just the name.
  put(main, asksInWords ? `${SLOT} ${column}` : main.joined ? SLOT_JOINED : SLOT);
  if (form && shape) template.body![form.name] = { type: "object", required: ["answer"], properties: { answer: { type: "string", description: column } } };
  for (const p of required) {
    if (p === main || (p === form && shape)) continue;
    // The one other thing we can supply is a currency the user wrote in the column's name: "Value in INR".
    const code = column.match(/\b[A-Z]{3}\b/)?.[0];
    if (!code || !/^(quote|to|currenc|vs)/.test(words(p.name)[0] ?? "")) return null;
    put(p, p.example && p.example === p.example.toLowerCase() ? code.toLowerCase() : code);
  }
  return template;
}

export function fillTemplate(template: Template, input: string): Template {
  const fill = (v: Json): Json => {
    if (typeof v === "string") return v.split(SLOT).join(input).split(SLOT_JOINED).join(input.trim().replace(/\s+/g, "_"));
    if (Array.isArray(v)) return v.map(fill);
    return v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, fill(x)])) : v;
  };
  const { route_id, ...parts } = template;
  return { route_id, ...(fill(parts as Json) as Omit<Template, "route_id">) };
}
