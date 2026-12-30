import { sameSite } from "./grade";

/**
 * The only place that knows about specific services. Every entry is read-only.
 * Produck's search decides which of these turn up for a job; this file says how
 * to ask them and where their answer is. It is plain data so that the workflow
 * a user copies follows exactly the same rules as the try-out they watched.
 */
export type ReadRule = {
  /** Where the answer is, e.g. "results.0.url". */
  path: string;
  /** Some services answer with their own page about the company; then the answer is a line inside its text. */
  ownPage?: { host: string; path: string; pattern: string };
};

export type Adapter = {
  routeId: string;
  /** "{company}" is replaced by the company's name. */
  request: Record<string, unknown>;
  read: ReadRule;
};

const QUESTION = "{company} company official website";

export const WEBSITE_ADAPTERS: Record<string, Adapter> = {
  companyenrich: {
    routeId: "companyenrich:get:/v2/companies/autocomplete",
    request: { query: { query: "{company}" } },
    read: { path: "companies.0.domain" },
  },
  exa: {
    routeId: "exa:post:/search",
    request: { body: { query: QUESTION, numResults: 1 } },
    read: { path: "results.0.url" },
  },
  tavily: {
    routeId: "tavily:post:/search",
    request: { body: { query: QUESTION, max_results: 1 } },
    read: {
      path: "results.0.url",
      ownPage: { host: "tavily.com", path: "results.0.content", pattern: "^Website:\\s*(\\S+)" },
    },
  },
};

export function fill<T>(value: T, company: string): T {
  if (typeof value === "string") return value.replaceAll("{company}", () => company) as T;
  if (Array.isArray(value)) return value.map((v) => fill(v, company)) as T;
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, fill(v, company)])) as T;
  return value;
}

const at = (body: unknown, path: string): unknown =>
  path.split(".").reduce<unknown>((value, key) => (value as Record<string, unknown> | null | undefined)?.[key], body);

export function readAnswer(rule: ReadRule, body: unknown): string | null {
  const answer = at(body, rule.path);
  if (typeof answer !== "string") return null;
  if (rule.ownPage && sameSite(answer, rule.ownPage.host)) {
    const text = at(body, rule.ownPage.path);
    const line = typeof text === "string" ? new RegExp(rule.ownPage.pattern, "m").exec(text)?.[1] : null;
    return line ?? answer;
  }
  return answer;
}
