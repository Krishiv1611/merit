/**
 * Services on Produck that can stand in for each other, tested by Merit. No dependencies.
 *
 *   import { understudy, viaProduck, inFile } from "./understudy.mjs";
 *   import { frankfurter, coingecko } from "./pairs.mjs";
 *   const ask = viaProduck({ key: process.env.PRODUCK_API_KEY });
 *   const rate = understudy({ main: frankfurter(ask), standIn: coingecko(ask), keep: inFile("replies.json") });
 *
 * How often each pair agreed, and every time it didn't: https://merit-theta-six.vercel.app/proof
 */

/** { from, to } → { from, to, rate, observedAt } */
export const frankfurter = (ask) => ({
  name: "Frankfurter",
  get: async ({ from, to }, signal) => {
    const r = await ask({ route_id: "frankfurter:get:/rate/{base}/{quote}", path_params: { base: from, quote: to } }, signal);
    // Working days only, so on a Monday the newest rate can be three days old. Holidays make it longer.
    if (!(Date.now() - Date.parse(r.date) < 6 * 864e5)) throw new Error("the rate is old");
    return { from, to, rate: r.rate, observedAt: r.date };
  },
});
export const coingecko = (ask) => ({
  name: "CoinGecko",
  get: async ({ from, to }, signal) => {
    const [a, b] = [from.toLowerCase(), to.toLowerCase()];
    const r = await ask({ route_id: "coingecko:get:/simple/price", query: { ids: "bitcoin", vs_currencies: `${a},${b}`, precision: "full", include_last_updated_at: "true" } }, signal);
    const coin = r.bitcoin ?? {};
    for (const c of [a, b]) if (!(coin[c] > 0)) throw new Error(`doesn't know ${c.toUpperCase()}`);
    if (!(Date.now() / 1000 - coin.last_updated_at < 3600)) throw new Error("the price is old");
    // One coin's price in both currencies. The one you want goes on top.
    return { from, to, rate: Number((coin[b] / coin[a]).toPrecision(6)), observedAt: new Date(coin.last_updated_at * 1000).toISOString() };
  },
});

/**
 * A city, or "city, country" → { city, code, lat, lon }, where `code` is the country's two letters.
 * An error marked `final` is about the question, not the service, so nobody else needs to be asked.
 */
export const geocoding = (ask) => ({
  name: "Open-Meteo Geocoding",
  get: async (input, signal) => {
    const [city, country] = input.split(",").map((s) => s.trim());
    const r = await ask({ route_id: "open-meteo-geocoding:get:/v1/search", query: { name: city, count: "20" } }, signal);
    const plain = (s) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
    // Its first result isn't always the one people mean: for Kochi, that is a smaller city in Japan.
    const [best, ...rest] = (r.results ?? []).filter((p) => p.population && p.country_code && plain(p.name) === plain(city) && (!country || [p.country ?? "", p.country_code].map(plain).includes(plain(country)))).sort((a, b) => b.population - a.population);
    if (!best) throw new Error(`doesn't know ${input}`);
    const other = rest.find((p) => p.country_code !== best.country_code && p.population > best.population / 4);
    if (other) throw Object.assign(new Error(`knows a ${city} in ${best.country} and one in ${other.country}, so add the country`), { final: true });
    return { city: best.name, code: best.country_code, lat: best.latitude, lon: best.longitude };
  },
});
export const wikipedia = (ask) => ({
  name: "Wikipedia",
  get: async (input, signal) => {
    const names = { England: "GB", Scotland: "GB", Wales: "GB", "Northern Ireland": "GB", "U.S.": "US", USA: "US", "South Korea": "KR", "Czech Republic": "CZ", Turkey: "TR", Myanmar: "MM" };
    const region = new Intl.DisplayNames("en", { type: "region", fallback: "none" });
    // Old codes still have names: VD is a Vietnam that is gone. Intl.Locale turns them into today's.
    for (let n = 0; n < 676; n++) { const code = String.fromCharCode(65 + (n / 26 | 0), 65 + n % 26), name = region.of(code); if (name) names[name] ??= new Intl.Locale(`und-${code}`).region; }
    const r = await ask({ route_id: "wikipedia:get:/page/summary/{title}", path_params: { title: input.trim().replace(/ /g, "_") } }, signal);
    if (r.type !== "standard" || !r.coordinates) throw new Error(`has no page about one place called ${input}`);
    // "City in Kerala, India": the country comes last. A city-state's own title is its country.
    const last = (text) => Object.entries(names).map(([name, code]) => [` ${text} `.search(new RegExp(`[ ,(]${name.replace(/\W/g, "\\$&")}[ ,.)]`)), name.length, code]).filter(([at]) => at >= 0).sort((a, b) => b[0] - a[0] || b[1] - a[1])[0]?.[2];
    const code = last(r.description ?? "") ?? names[r.title] ?? last((r.extract ?? "").split(/(?<=[a-z]{3})\. /)[0]);
    const wanted = names[input.split(",")[1]?.trim()];
    if (!code || (wanted && wanted !== code)) throw new Error(`doesn't say which country ${input} is in`);
    return { city: r.title.split(",")[0], code, lat: r.coordinates.lat, lon: r.coordinates.lon };
  },
});

/** A question → [{ title, url, text }]. Exa sends no text, so it can't stand in for an app that reads it. */
export const exa = (ask) => ({
  name: "Exa",
  get: async (query, signal) => (await ask({ route_id: "exa:post:/search", body: { query } }, signal)).results.map((r) => ({ title: r.title ?? "", url: r.url, text: r.text ?? "" })),
});
export const tavily = (ask) => ({
  name: "Tavily",
  get: async (query, signal) => (await ask({ route_id: "tavily:post:/search", body: { query, max_results: 10 } }, signal)).results.map((r) => ({ title: r.title ?? "", url: r.url, text: r.content ?? "" })),
});
export const firecrawl = (ask) => ({
  name: "Firecrawl",
  get: async (query, signal) => (await ask({ route_id: "firecrawl:post:/search", body: { query, limit: 10 } }, signal)).data.web.map((r) => ({ title: r.title ?? "", url: r.url, text: r.description ?? "" })),
});

/** An address → { url, title, text }, the words of that page. */
export const firecrawlPage = (ask) => ({
  name: "Firecrawl",
  get: async (url, signal) => { const { data } = await ask({ route_id: "firecrawl:post:/scrape", body: { url, formats: ["markdown"] } }, signal); return { url, title: data.metadata?.title ?? "", text: data.markdown }; },
});
export const tavilyPage = (ask) => ({
  name: "Tavily",
  get: async (url, signal) => { const [page] = (await ask({ route_id: "tavily:post:/extract", body: { urls: [url] } }, signal)).results; if (!page?.raw_content) throw new Error("couldn't read that page"); return { url, title: page.title ?? "", text: page.raw_content }; },
});

/** A text → the sound of it, as the bytes of an MP3. */
export const elevenlabs = (ask) => ({
  name: "ElevenLabs",
  get: async (text, signal) => {
    const { file } = await ask({ route_id: "elevenlabs:post:/v1/text-to-speech/{voice_id}", path_params: { voice_id: "JBFqnCBsd6RMkjVDRZzb" }, body: { text, model_id: "eleven_multilingual_v2" } }, signal);
    // It sends a link that stops working after an hour. Fetch it now, or keep nothing.
    return new Uint8Array(await (await fetch(file.s3url, { signal })).arrayBuffer());
  },
});
export const deepgram = (ask) => ({
  name: "Deepgram",
  get: async (text, signal) => Uint8Array.from(atob((await ask({ route_id: "deepgram:post:/v1/speak", body: { text } }, signal)).audio), (c) => c.charCodeAt(0)),
});

/** What can't be right is never shown. `reference` is a dated list of rates for one dollar. */
export const validRate = (reference) => (v, { from, to }) => {
  if (v?.from !== from || v?.to !== to || !Number.isFinite(v.rate) || v.rate <= 0 || !Date.parse(v.observedAt)) return false;
  const usual = reference[to] / reference[from];
  return Number.isFinite(usual) && v.rate > usual / 2 && v.rate < usual * 2;
};
/** What one dollar was on that day, to tell a possible rate from an impossible one. Written by scripts/catalogue.mjs. */
const USUAL = /*usual*/{"date":"2026-12-31","rates":{"AED":3.67,"ALL":84,"AMD":357,"ARS":1630,"AUD":1.54,"AZN":1.7,"BAM":1.84,"BDT":125,"BHD":0.376,"BOB":11.8,"BRL":5.7,"CAD":1.44,"CHF":0.868,"CLP":1020,"CNY":6.66,"COP":3450,"CRC":448,"CZK":23.1,"DKK":7.05,"DOP":61.8,"DZD":141,"EGP":53.5,"ETB":162,"EUR":0.942,"FJD":2.33,"GBP":0.786,"GEL":2.58,"GHS":11.8,"GTQ":7.67,"HKD":7.85,"HNL":26.9,"HUF":343,"IDR":18500,"ILS":3.34,"INR":93.6,"ISK":127,"JMD":158,"JOD":0.709,"JPY":163,"KES":130,"KHR":4090,"KRW":1330,"KWD":0.312,"KZT":454,"LAK":22500,"LKR":334,"MAD":10.3,"MDL":18.8,"MKD":57.9,"MMK":2100,"MNT":3630,"MUR":46.7,"MVR":15.4,"MXN":20,"MYR":4.17,"NGN":1390,"NOK":10,"NPR":150,"NZD":1.87,"OMR":0.385,"PEN":3.5,"PGK":4.53,"PHP":64.3,"PKR":276,"PLN":4.19,"PYG":6260,"QAR":3.64,"RON":5.05,"RSD":111,"RUB":83.3,"RWF":1480,"SAR":3.75,"SEK":10.6,"SGD":1.3,"THB":34,"TND":3.14,"TRY":51.8,"TTD":6.78,"TWD":33.1,"TZS":2810,"UAH":45.3,"UGX":4340,"USD":1,"UYU":41.4,"UZS":12300,"VND":26000,"XAF":618,"XOF":618,"ZAR":17.9,"ZMW":22.6}}/*usual*/;
/** Use it as `valid` for a rate: a decimal point in the wrong place counts as no answer, so the understudy goes on. */
export const likelyRate = (v, input) => validRate(USUAL.rates)(v, input);
export const validPlace = (v) => /^[A-Z]{2}$/.test(v?.code ?? "") && Math.abs(v.lat) <= 90 && Math.abs(v.lon) <= 180;

export const sameRate = (a, b) => Math.abs(a.rate / b.rate - 1) < 0.01;
export const samePlace = (a, b) => a.code === b.code && Math.abs(a.lat - b.lat) < 0.5 && Math.abs(a.lon - b.lon) < 0.5;
export const validResults = (v) => Array.isArray(v) && v.length > 0 && v.every((r) => /^https?:/.test(r.url) && r.title);
