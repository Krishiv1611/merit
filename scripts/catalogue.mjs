// Writes data/pairs.json, the list agents read, from the results in data/pairs-results.json.
// Also keeps today's rates for one dollar, so that an upside-down rate can be told from a real one.
// Usage: node --env-file=.env.local scripts/catalogue.mjs [--rates]
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import * as pairs from "../public/pairs.mjs";
import { viaProduck } from "../public/understudy.mjs";

const results = JSON.parse(readFileSync("data/pairs-results.json", "utf8"));
const cast = JSON.parse(readFileSync("data/cast.json", "utf8"));
/** Each service is scored for itself. */
const score = (job, name) => ({ right: cast[job].filter((r) => r[name].right).length, of: cast[job].length });
const service = (fn, route, standsIn, trap) => ({ name: pairs[fn](() => {}).name, route, standsIn, trap, export: fn });
const voices = readdirSync("public/voices").length / 2;
const list = [
  {
    job: "exchange rate", call: "rate", valid: "likelyRate", validFrom: true, example: "{ from: \"USD\", to: \"INR\" }", free: true, asks: '{ from: "USD", to: "INR" }', gives: "{ from, to, rate, observedAt }",
    limits: "Rates between ordinary currencies, for showing a price. Not for trading, and not the price of a coin.",
    agreed: results.rate.agreed, tried: results.rate.tried, testedAt: results.rate.testedAt, meaning: "within 1% of each other at the same moment",
    services: [
      service("frankfurter", "frankfurter:get:/rate/{base}/{quote}", true, "New rates on working days only, so check the date."),
      service("coingecko", "coingecko:get:/simple/price", true, "Price one coin in both currencies and divide `to` by `from`; the other way round is upside down. Often busy: it asks for about 3 seconds, so wait once."),
    ],
  },
  {
    job: "country of a city", call: "place", valid: "(v) => /^[A-Z]{2}$/.test(v.code)", example: "\"Mumbai\"", free: true, asks: '"Mumbai", or "Valencia, Spain"', gives: "{ city, code, lat, lon }, where code is the country's two letters",
    limits: "Known cities. When several countries have a city of that name, the country has to be given. Not for companies, addresses or villages.",
    agreed: results.place.agreed, tried: results.place.tried, testedAt: results.place.testedAt, meaning: "the same country and within half a degree, or no answer from both for a city that doesn't exist",
    services: [
      service("geocoding", "open-meteo-geocoding:get:/v1/search", true, "The first result isn't always the big one: Kochi gives Japan before India. Take the most populous."),
      service("wikipedia", "wikipedia:get:/page/summary/{title}", true, "Underscores in titles. A shared name can be a page that only lists meanings, with status 200."),
    ],
  },
  {
    job: "web search", call: "search", valid: "(v) => v.length > 0", example: "\"your question\"", free: false, asks: "a question", gives: "[{ title, url, text }]",
    limits: "Costs credits. The results differ, so compare whether the answer is there, not the lists. Exa sends no text here, so it never stands in for the other two.",
    agreed: Math.min(score("search", "Tavily").right, score("search", "Firecrawl").right), tried: cast.search.length, testedAt: cast.testedAt, meaning: "each stand-in had the known answer in its first five results",
    services: [
      { ...service("exa", "exa:post:/search", false, "On Produck's shared account it sends titles and links, without text."), ...score("search", "Exa") },
      { ...service("tavily", "tavily:post:/search", true, "The text is in `content`, not `text`."), ...score("search", "Tavily") },
      { ...service("firecrawl", "firecrawl:post:/search", true, "The results are in `data.web`, and the text in `description`."), ...score("search", "Firecrawl") },
    ],
  },
  {
    job: "read a web page", call: "read", valid: "(v) => v.text.length > 0", example: "\"https://example.com/\"", free: false, asks: "an address", gives: "{ url, title, text }",
    limits: "Costs credits. Public pages. Compare the words, not the layout: Firecrawl sends Markdown, Tavily mostly plain text, and either may leave out the heading at the top.",
    agreed: Math.min(...["Tavily", "Firecrawl"].map((n) => cast.pageAgain.filter((r) => r[n].right).length)), tried: cast.pageAgain.length, testedAt: cast.pageAgainAt, meaning: "each found the sentence that we knew was on the page",
    services: ["Firecrawl", "Tavily"].map((n) => ({ ...service(n === "Tavily" ? "tavilyPage" : "firecrawlPage", n === "Tavily" ? "tavily:post:/extract" : "firecrawl:post:/scrape", true, n === "Tavily" ? "The text is in `results[0].raw_content`. A page it can't read is in `failed_results`, with status 200." : "The text is in `data.markdown`."), right: cast.pageAgain.filter((r) => r[n].right).length, of: cast.pageAgain.length })),
  },
  {
    job: "say a text aloud", call: "say", valid: "(v) => v.length > 2000", example: "\"Good evening.\"", free: false, asks: "a text of up to a few sentences", gives: "the bytes of an MP3",
    limits: "Costs credits. The voice changes. English lines tested. We checked that both spoke, not which sounds better.",
    agreed: voices, tried: voices, testedAt: "2026-12-31", meaning: "both sent a playable MP3 of the same short line. That is not a judgement of the voices",
    services: [
      service("elevenlabs", "elevenlabs:post:/v1/text-to-speech/{voice_id}", true, "Sends a link that stops working after an hour. Produck's shared account allows about 40 voices only; this is one of them."),
      service("deepgram", "deepgram:post:/v1/speak", true, "Sends the sound itself as base64 in `audio`, not a link."),
    ],
  },
];
writeFileSync("data/pairs.json", `${JSON.stringify(list, null, 1)}\n`);
for (const p of list) console.log(p.job, `${p.agreed}/${p.tried}`, p.services.map((s) => s.name).join(", "));
// The same dated rates go into merit.mjs, which has to stand on its own.
{
  const { date, rates } = JSON.parse(readFileSync("data/reference-rates.json", "utf8"));
  const kept = [...new Set(Object.values(JSON.parse(readFileSync("data/currencies.json", "utf8"))))].filter((c) => rates[c]).sort();
  for (const path of ["public/merit.mjs", "public/pairs.mjs"]) writeFileSync(path, readFileSync(path, "utf8").replace(/\/\*usual\*\/.*?\/\*usual\*\//, `/*usual*/${JSON.stringify({ date, rates: Object.fromEntries(kept.map((c) => [c, Number(rates[c].toPrecision(3))])) })}/*usual*/`));
}
// merit.mjs is one file, so it carries copies of what looks at a message.
for (const name of ["sources", "claims"]) {
  const MARK = new RegExp(`/\\*${name}\\*/[\\s\\S]*?/\\*${name}\\*/`), [own] = MARK.exec(readFileSync(`public/${name}.mjs`, "utf8"));
  writeFileSync("public/merit.mjs", readFileSync("public/merit.mjs", "utf8").replace(MARK, () => own));
}
if (process.argv.includes("--rates")) {
  const rows = await viaProduck({ key: process.env.PRODUCK_API_KEY })({ route_id: "frankfurter:get:/rates", query: { base: "USD" } });
  const rates = Object.fromEntries((Array.isArray(rows) ? rows : Object.entries(rows.rates).map(([quote, rate]) => ({ quote, rate }))).map((r) => [r.quote, r.rate]));
  writeFileSync("data/reference-rates.json", `${JSON.stringify({ date: new Date().toISOString().slice(0, 10), rates: { ...rates, USD: 1 } })}\n`);
  const missing = [...new Set(Object.values(JSON.parse(readFileSync("data/currencies.json", "utf8"))))].filter((c) => c !== "USD" && !rates[c]);
  console.log(Object.keys(rates).length, "rates; no reference for", missing.join(" ") || "none");
}
