import { sameSite } from "./grade";

/**
 * The only place that knows about specific services. Every entry is read-only.
 * Produck's search decides which of these turn up for a job; this file decides
 * how to ask them and where their answer is.
 */
export type Adapter = {
  routeId: string;
  args: (company: string) => Record<string, unknown>;
  extract: (body: unknown) => string | null;
};

const firstUrl = (body: unknown): string | null => {
  const url = (body as { results?: { url?: unknown }[] } | null)?.results?.[0]?.url;
  return typeof url === "string" ? url : null;
};

/** Tavily often answers with its own company card, where the website is a line of text and the link is Tavily's. */
const tavilyWebsite = (body: unknown): string | null => {
  const url = firstUrl(body);
  if (!url || !sameSite(url, "tavily.com")) return url;
  const content = (body as { results: { content?: unknown }[] }).results[0]?.content;
  return typeof content === "string" ? (/^Website:\s*(\S+)/m.exec(content)?.[1] ?? url) : url;
};

export const WEBSITE_ADAPTERS: Record<string, Adapter> = {
  companyenrich: {
    routeId: "companyenrich:get:/v2/companies/autocomplete",
    args: (company) => ({ query: { query: company } }),
    extract: (body) => {
      const domain = (body as { companies?: { domain?: unknown }[] } | null)?.companies?.[0]?.domain;
      return typeof domain === "string" ? domain : null;
    },
  },
  exa: {
    routeId: "exa:post:/search",
    args: (company) => ({ body: { query: `${company} company official website`, numResults: 1 } }),
    extract: firstUrl,
  },
  tavily: {
    routeId: "tavily:post:/search",
    args: (company) => ({ body: { query: `${company} company official website`, max_results: 1 } }),
    extract: tavilyWebsite,
  },
};
