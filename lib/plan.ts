/** Works out what to send a route from its own description. Nothing here knows any service. */
export type Param = { name: string; in: "query" | "path" | "body"; required: boolean; type?: string; example?: string; choices?: boolean };
export type Route = { id: string; method: string; params: Param[] };
export type Template = { route_id: string; query?: Record<string, string>; path_params?: Record<string, string>; body?: Record<string, string> };

export const SLOT = "{input}";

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

function fit(p: Param, inputs: string[]): number {
  if (p.choices || (p.type && p.type !== "string")) return -1;
  const last = words(p.name).at(-1);
  return HOLDS.findIndex(([word, accepts]) => word === last && inputs.every((v) => accepts.test(v)));
}

/** A template with SLOT where each row's value goes, or null when Merit can't tell what to send. */
export function planFor(route: Route, column: string, inputs: string[]): Template | null {
  const best = (list: Param[]) =>
    list.map((p) => ({ p, rank: fit(p, inputs) })).filter((x) => x.rank >= 0).sort((a, b) => a.rank - b.rank || a.p.name.length - b.p.name.length)[0]?.p;
  const required = route.params.filter((p) => p.required);
  const main = best(required) ?? best(route.params.filter((p) => !p.required));
  if (!main) return null;

  const template: Template = { route_id: route.id };
  const put = (p: Param, value: string) => ((template[p.in === "path" ? "path_params" : p.in] ??= {})[p.name] = value);
  // A search box posted to a service takes a question; a lookup takes just the name.
  put(main, route.method === "POST" && main.in === "body" ? `${SLOT} ${column}` : SLOT);
  for (const p of required) {
    if (p === main) continue;
    // The one other thing we can supply is a currency the user wrote in the column's name: "Value in INR".
    const code = column.match(/\b[A-Z]{3}\b/)?.[0];
    if (!code || !/^(quote|to|currenc|vs)/.test(words(p.name)[0] ?? "")) return null;
    put(p, p.example && p.example === p.example.toLowerCase() ? code.toLowerCase() : code);
  }
  return template;
}

export function fillTemplate(template: Template, input: string): Template {
  const fill = (part?: Record<string, string>) => part && Object.fromEntries(Object.entries(part).map(([k, v]) => [k, v.split(SLOT).join(input)]));
  return JSON.parse(JSON.stringify({ route_id: template.route_id, query: fill(template.query), path_params: fill(template.path_params), body: fill(template.body) }));
}
