import { expect, it } from "vitest";
import catalogue from "../data/pairs.json";
import reference from "../data/reference-rates.json";
import cast from "../data/cast.json";
import { SERVICES } from "../public/merit.mjs";
import results from "../data/pairs-results.json";
import * as pairs from "../public/pairs.mjs";
import { likelyRate, samePlace, sameRate, validPlace, validRate } from "../public/pairs.mjs";
import { readReply } from "../public/understudy.mjs";

const today = () => new Date().toISOString().slice(0, 10);
const now = () => Math.floor(Date.now() / 1000);
const page = (title: string, description: string, extra = {}) => ({ type: "standard", title, description, extract: `${title} is a place. It is old.`, coordinates: { lat: 1, lon: 2 }, ...extra });
/** Small copies of what each service really sends. */
const WORLD: Record<string, (r: any) => unknown> = {
  "frankfurter:get:/rate/{base}/{quote}": () => ({ date: today(), base: "USD", quote: "INR", rate: 93.56 }),
  "coingecko:get:/simple/price": () => ({ bitcoin: { usd: 49161, inr: 4607091, last_updated_at: now() } }),
  "open-meteo-geocoding:get:/v1/search": (r) => ({ results: ({
    Kochi: [{ name: "Kochi", country: "Japan", country_code: "JP", population: 33205, latitude: 33.5, longitude: 133.5 }, { name: "Kochi", country: "India", country_code: "IN", population: 633553, latitude: 9.9, longitude: 76.2 }],
    Valencia: [{ name: "Valencia", country: "Venezuela", country_code: "VE", population: 1385083, latitude: 10.1, longitude: -68 }, { name: "Valencia", country: "Spain", country_code: "ES", population: 792492, latitude: 39.4, longitude: -0.3 }],
  } as Record<string, unknown[]>)[r.query.name] }),
  "wikipedia:get:/page/summary/{title}": (r) => ({
    Nairobi: page("Nairobi", "Capital and largest city of Kenya"),
    Hanoi: page("Hanoi", "Capital of Vietnam"),
    Kochi: page("Kochi", "City in Kerala, India"),
    Austin: page("Austin", "Capital city of Texas, U.S."),
    Niamey: page("Niamey", "Capital and largest city of Niger"),
    Singapore: page("Singapore", "City-state in Southeast Asia"),
    Georgia: page("Georgia", "Topics referred to by the same term", { type: "disambiguation" }),
    Banana: page("Banana", "Fruit", { coordinates: undefined }),
    "Valencia,_Spain": page("Valencia", "City in Spain"),
    "Valencia,_Chile": page("Valencia", "City in Spain"),
  } as Record<string, unknown>)[r.path_params.title],
  "firecrawl:post:/search": () => ({ success: true, data: { web: [{ title: "Danube", url: "https://a.test", description: "It flows through Budapest.", position: 1 }] } }),
  "firecrawl:post:/scrape": () => ({ success: true, data: { markdown: "The Danube runs through it.", metadata: { title: "Budapest" } } }),
  "tavily:post:/extract": () => ({ results: [{ url: "https://a.test", title: "Budapest", raw_content: "The Danube runs through it." }], failed_results: [] }),
  "exa:post:/search": () => ({ results: [{ title: "Danube", url: "https://a.test" }] }),
  "tavily:post:/search": () => ({ results: [{ title: "Danube", url: "https://a.test", content: "It flows through Budapest." }] }),
  "deepgram:post:/v1/speak": () => ({ audio: btoa("ID3 sound") }),
};
const ask = async (r: any) => { const body = WORLD[r.route_id]!(r); return readReply(body ? { status: 200, body } : { status: 404 }); };
const service = (name: string) => (pairs as any)[catalogue.flatMap((p) => p.services).find((s) => s.name === name)!.export](ask);

it("names a real export for every service, and a contract that works", () => {
  for (const p of catalogue) {
    for (const s of p.services) expect((pairs as any)[s.export](ask)).toMatchObject({ name: s.name, get: expect.any(Function) });
    expect((pairs as any)[p.valid] ?? (0, eval)(p.valid)).toEqual(expect.any(Function));
  }
});
it("offers only pairs that were really tried and passed", () => {
  expect(catalogue.map((p) => p.job)).toEqual(["exchange rate", "country of a city", "web search", "read a web page", "say a text aloud"]);
  for (const p of catalogue) {
    expect(p.tried).toBeGreaterThanOrEqual(5);
    expect(p.agreed / p.tried).toBeGreaterThanOrEqual(0.9);
    expect(Date.parse(p.testedAt)).toBeGreaterThan(0);
    expect(p.services.some((s) => s.standsIn)).toBe(true);
  }
  expect(catalogue[0]).toMatchObject({ agreed: results.rate.runs.filter((r) => r.agree).length, tried: results.rate.runs.length });
  expect(catalogue[1]).toMatchObject({ agreed: results.place.runs.filter((r) => r.agree).length, tried: results.place.runs.length });
});
it("scores every search service for itself, and offers only those that passed", () => {
  const right = (name: "Exa" | "Tavily" | "Firecrawl") => cast.search.filter((r) => r[name].right).length;
  expect(catalogue[2]!.services.map((s: any) => [s.name, s.right, s.of, s.standsIn])).toEqual([["Exa", right("Exa"), 15, false], ["Tavily", right("Tavily"), 15, true], ["Firecrawl", right("Firecrawl"), 15, true]]);
  for (const s of catalogue[2]!.services.filter((x) => x.standsIn) as any[]) expect(s.right).toBeGreaterThanOrEqual(14);
  // Pages: the first round failed. The second passed for these two, and Exa wasn't asked again.
  for (const name of ["Tavily", "Firecrawl"] as const) expect(cast.pageAgain.filter((r) => r[name].right).length).toBeGreaterThanOrEqual(9);
  expect(Object.entries(SERVICES).filter(([, it]) => it.kind === "page" && it.ask).map(([id]) => id)).toEqual(["firecrawl:post:/scrape", "tavily:post:/extract"]);
});
it("reads the same rate from both, the right way up", async () => {
  const input = { from: "USD", to: "INR" }, valid = validRate(reference.rates);
  const [a, b] = await Promise.all([service("Frankfurter").get(input), service("CoinGecko").get(input)]);
  expect([a.rate, b.rate]).toEqual([93.56, 93.7143]);
  expect(sameRate(a, b) && valid(a, input) && valid(b, input)).toBe(true);
  expect(valid({ ...a, rate: 1 / a.rate }, input)).toBe(false);
  expect(valid(a, { from: "USD", to: "JPY" })).toBe(false);
  expect([likelyRate(a, input), likelyRate({ ...a, rate: a.rate / 100 }, input), likelyRate({ ...a, rate: a.rate * 10 }, input)]).toEqual([true, false, false]);
  expect(valid({ ...a, observedAt: undefined }, input)).toBe(false);
});
it("refuses old rates and currencies a service doesn't know", async () => {
  const old = { ...WORLD };
  WORLD["frankfurter:get:/rate/{base}/{quote}"] = () => ({ date: "2026-01-02", rate: 90 });
  WORLD["coingecko:get:/simple/price"] = () => ({ bitcoin: { usd: 1, inr: 2, last_updated_at: now() - 9000 } });
  await expect(service("Frankfurter").get({ from: "USD", to: "INR" })).rejects.toThrow("old");
  await expect(service("CoinGecko").get({ from: "USD", to: "INR" })).rejects.toThrow("old");
  Object.assign(WORLD, old);
  await expect(service("CoinGecko").get({ from: "USD", to: "EGP" })).rejects.toThrow("doesn't know EGP");
});
it("finds the city people mean, and asks when a name is shared", async () => {
  const map = service("Open-Meteo Geocoding");
  expect(await map.get("Kochi")).toMatchObject({ code: "IN" });
  await expect(map.get("Valencia")).rejects.toMatchObject({ final: true, message: expect.stringContaining("add the country") });
  expect(await map.get("Valencia, Spain")).toMatchObject({ code: "ES" });
  await expect(map.get("Zyqvornia")).rejects.toThrow("doesn't know");
});
it("reads the country out of a page's own words", async () => {
  const wiki = service("Wikipedia"), code = async (city: string) => (await wiki.get(city)).code;
  expect(await Promise.all(["Nairobi", "Hanoi", "Kochi", "Austin", "Niamey", "Singapore", "Valencia, Spain"].map(code))).toEqual(["KE", "VN", "IN", "US", "NE", "SG", "ES"]);
  for (const no of ["Georgia", "Banana", "Valencia, Chile", "Zyqvornia"]) await expect(wiki.get(no)).rejects.toThrow();
  expect(validPlace(await wiki.get("Nairobi")) && samePlace({ code: "KE", lat: 1.1, lon: 2 }, await wiki.get("Nairobi"))).toBe(true);
});
it("gives search results and speech one shape each", async () => {
  expect(await service("Exa").get("q")).toEqual([{ title: "Danube", url: "https://a.test", text: "" }]);
  expect(await service("Tavily").get("q")).toEqual([{ title: "Danube", url: "https://a.test", text: "It flows through Budapest." }]);
  expect(await service("Firecrawl").get("q")).toEqual(await service("Tavily").get("q"));
  expect(await pairs.firecrawlPage(ask).get("https://a.test")).toEqual({ url: "https://a.test", title: "Budapest", text: "The Danube runs through it." });
  expect(await pairs.tavilyPage(ask).get("https://a.test")).toEqual({ url: "https://a.test", title: "Budapest", text: "The Danube runs through it." });
  expect(new TextDecoder().decode(await service("Deepgram").get("hi"))).toBe("ID3 sound");
});
