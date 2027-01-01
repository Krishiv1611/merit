import { expect, it, vi } from "vitest";
import { lie, perform, PLUGS, type Kept, type Plug } from "../lib/show";
import { narrate } from "../lib/narrate";
import { receipt } from "../lib/receipt";
import { Failed, inMemory } from "../public/understudy.mjs";

const today = new Date().toISOString().slice(0, 10);
const CITY: Record<string, [string, string]> = { Mumbai: ["IN", "India"], Tokyo: ["JP", "Japan"], "New York City": ["US", "the United States"] };
const router = () => vi.fn(async (r: any) => {
  const city = (r.query?.name ?? r.path_params?.title ?? "").replace(/_/g, " ");
  if (r.route_id.startsWith("frankfurter")) return { date: today, rate: r.path_params.quote === "JPY" ? 162.6 : 93.56 };
  if (r.route_id.startsWith("coingecko")) return { bitcoin: { usd: 100, inr: 9353, jpy: 16250, last_updated_at: Math.floor(Date.now() / 1000) } };
  if (!CITY[city]) { if (r.route_id.startsWith("wikipedia")) throw new Failed("answered 404"); return { generationtime_ms: 0.1 }; }
  if (r.route_id.startsWith("wikipedia")) return { type: "standard", title: city, description: `City in ${CITY[city]![1]}`, coordinates: { lat: 1, lon: 2 } };
  return { results: [{ name: city, country_code: CITY[city]![0], population: 9, latitude: 1, longitude: 2 }] };
});
const saved = (...cities: string[]): Kept => Object.fromEntries(cities.flatMap((c) => [[`place:"${c}"`, { value: { city: c, code: CITY[c]![0], lat: 1, lon: 2 }, service: "Open-Meteo Geocoding", at: "2026-12-31T16:00:00.000Z" }], ['rate:{"from":"USD","to":"INR"}', { value: { from: "USD", to: "INR", rate: 90, observedAt: "2026-12-31" }, service: "Frankfurter", at: "2026-12-31T16:00:00.000Z" }]]));
const show = (city: string, pulled: Plug[] = [], more = {}) => perform({ city, pulled, ask: router(), keep: inMemory(), saved: {}, ...more });

// Every way to pull the three plugs that make calls, with who must answer and the price that must be shown.
it.each([
  [[], "main", "Open-Meteo Geocoding", "main", "Frankfurter", 4584],
  [["place"], "understudy", "Wikipedia", "main", "Frankfurter", 4584],
  [["rate"], "main", "Open-Meteo Geocoding", "understudy", "CoinGecko", 4583],
  [["place", "rate"], "understudy", "Wikipedia", "understudy", "CoinGecko", 4583],
  [["produck"], "last good reply", "Open-Meteo Geocoding", "last good reply", "Frankfurter", 4410],
  [["place", "produck"], "last good reply", "Open-Meteo Geocoding", "last good reply", "Frankfurter", 4410],
  [["rate", "produck"], "last good reply", "Open-Meteo Geocoding", "last good reply", "Frankfurter", 4410],
  [["place", "rate", "produck"], "last good reply", "Open-Meteo Geocoding", "last good reply", "Frankfurter", 4410],
] as [Plug[], string, string, string, string, number][])("with %j pulled, says who answered and gives the right price", async (pulled, placeBy, placeName, rateBy, rateName, price) => {
  const s = await show("Mumbai", pulled, { saved: saved("Mumbai") });
  expect(s.place).toMatchObject({ by: placeBy, service: placeName, value: { code: "IN" } });
  expect(s.rate).toMatchObject({ by: rateBy, service: rateName });
  expect(Math.round(s.price!)).toBe(price);
  expect(s.currency).toBe("INR");
  if (placeBy === "last good reply") expect(s.place).toMatchObject({ at: "2026-12-31T16:00:00.000Z" });
});
it("never gives a price without a source", async () => {
  const s = await show("Zyqvornia");
  expect(s).toMatchObject({ price: null, currency: null, rate: null, place: { error: expect.stringContaining("Zyqvornia") } });
  const t = await show("Tokyo", ["produck"], { saved: saved("Mumbai") });
  expect(t).toMatchObject({ price: null, place: { error: expect.any(String), why: [expect.stringContaining("unplugged"), expect.stringContaining("unplugged")] } });
});
it("doesn't mix up two visitors who pull different plugs at the same moment", async () => {
  const keep = inMemory();
  const [a, b] = await Promise.all([show("Mumbai", ["rate"], { keep }), show("Mumbai", ["place"], { keep })]);
  expect([a.place, a.rate, b.place, b.rate].map((x: any) => x.by)).toEqual(["main", "understudy", "understudy", "main"]);
});
it("keeps the preset cities up when Produck is really down, or our own limit says no", async () => {
  const down = vi.fn(async () => { throw new Failed("couldn't be asked: Produck answered 503"); });
  expect(await show("Mumbai", [], { ask: down, saved: saved("Mumbai") })).toMatchObject({ price: 4410, place: { by: "last good reply" } });
  const never = router();
  expect(await show("Mumbai", [], { ask: never, resting: true, saved: saved("Mumbai") })).toMatchObject({ price: 4410, place: { why: [expect.stringContaining("resting"), expect.any(String)] } });
  expect(never).not.toHaveBeenCalled();
});
it("asks nobody for a rate from dollars to dollars", async () => {
  const ask = router();
  expect(await show("New York City", ["rate"], { ask })).toMatchObject({ price: 49, currency: "USD", rate: null });
  expect(ask.mock.calls.some(([r]) => /frankfurter|coingecko/.test(r.route_id))).toBe(false);
});
it("reads plugs from a request and drops what it doesn't know", () => {
  expect(PLUGS.map((p) => p.id)).toEqual(["place", "rate", "voice", "produck"]);
});
it("says what happened, and never more than it knows", async () => {
  const say = async (city: string, pulled: Plug[] = [], more = {}) => narrate(await show(city, pulled, more), pulled);
  const down = async () => { throw new Failed("couldn't be asked: Produck answered 503"); };
  expect(await say("Mumbai")).toBe("Everyone is on. Go on, unplug something.");
  expect(await say("Mumbai", ["rate"])).toMatch(/^Frankfurter is unplugged. CoinGecko is on, in \d\.\d s\.$/);
  expect(await say("Mumbai", ["produck"], { saved: saved("Mumbai") })).toBe("Produck is unplugged, so nobody can be asked. This is the last good reply, from 31 Dec, 21:30 IST.");
  expect(await say("Zyqvornia")).toBe("Nobody here knows a city called Zyqvornia. So there is no price.");
  // Not asked is not the same as not known.
  expect(await say("Tokyo", [], { resting: true })).toBe("Live calls are resting: today’s limit is reached. There is no earlier reply for Tokyo, so there is no price.");
  expect(await say("Tokyo", [], { ask: down })).toBe("Nobody could be reached just now. There is no earlier reply for Tokyo, so there is no price.");
  expect(await say("Mumbai", [], { ask: down, saved: saved("Mumbai") })).toMatch(/^Nobody could find the city just now, understudy included\. We didn’t plan that\. This is the last good reply/);
  const offline = async () => { throw new Failed("can't be asked: there is no internet"); };
  expect(await say("Mumbai", [], { ask: offline, saved: saved("Mumbai") })).toBe("You just unplugged the whole internet, so nobody can be asked. This is the last good reply, from 31 Dec, 21:30 IST.");
  expect(await say("Tokyo", [], { ask: offline })).toBe("You just unplugged the whole internet, so nobody can be asked. There is no earlier reply for Tokyo, so there is no price.");
  expect(await say("New York City", ["rate"])).toContain("dollars");
});
it("moves the decimal point of a real reply, and lets the understudy's rate through instead", async () => {
  const keep = inMemory();
  const { said, rate } = await lie({ ask: router(), keep, saved: saved("Mumbai") });
  expect(said).toBeCloseTo(0.9356, 6);
  expect(rate).toMatchObject({ by: "understudy", service: "CoinGecko", value: { rate: 93.53 }, why: [expect.stringContaining("Frankfurter")] });
  // The lie is never kept for later.
  expect(await keep.get('rate:{"from":"USD","to":"INR"}')).not.toMatchObject({ value: { rate: said } });
});
it("still has a dated rate for the email when nobody can be asked", async () => {
  const offline = async () => { throw new Failed("can't be asked: there is no internet"); };
  for (const more of [{ ask: offline }, { ask: router(), resting: true }]) expect(await lie({ keep: inMemory(), saved: saved("Mumbai"), ...more })).toMatchObject({ said: null, rate: { by: "last good reply", value: { rate: 90 }, at: "2026-12-31T16:00:00.000Z" } });
});
it("says on the first page what OSV says, and asks about the better version too", async () => {
  const ask = vi.fn(async (r: any) => ({ vulns: r.body.version === "5.2.8" ? [{ id: "A", database_specific: { severity: "CRITICAL" }, affected: [{ package: { name: "django", ecosystem: "PyPI" }, ranges: [{ type: "ECOSYSTEM", events: [{ introduced: "5.2" }, { fixed: "5.2.9" }] }] }] }] : [] }));
  expect(await receipt(ask as any)).toEqual({ text: "OSV lists 1 known hole in Django 5.2.8, rated critical. It lists none in 5.2.9.", at: expect.any(String) });
  expect(ask.mock.calls.map(([r]) => r.body.version)).toEqual(["5.2.8", "5.2.9"]);
});
