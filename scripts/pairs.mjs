// Asks both sides of a pair the same questions at the same moment and keeps every result, disagreements included.
// Usage: node --env-file=.env.local scripts/pairs.mjs [rate] [place]      (free services only)
//        node --env-file=.env.local scripts/pairs.mjs --paid search       (one call at a time, never repeated, stops at the first failure)
// The questions were committed before each run. The first round of cities got 17 of 20: a bug with old country codes
// (Hanoi), and two names that several countries share (Valencia, San Jose). It is kept in the results as "place, first round".
// After the fixes, a new round of cities was written down and run once. Shared names now need the country.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { Failed, viaProduck } from "../public/understudy.mjs";
import { coingecko, exa, frankfurter, geocoding, samePlace, sameRate, tavily, validResults, wikipedia } from "../public/pairs.mjs";

const ROUNDS = {
  rate: { job: "exchange rate", sides: [frankfurter, coingecko], same: sameRate, inputs: ["USD INR", "EUR INR", "GBP JPY", "USD BRL", "EUR GBP", "CHF SEK", "AUD NZD", "USD ZAR", "EUR PLN", "USD KRW", "SGD MYR", "USD EGP"].map((p) => ({ from: p.slice(0, 3), to: p.slice(4) })) },
  // The last three don't exist. The right answer for them is no answer, from both.
  place: { job: "country of a city", sides: [geocoding, wikipedia], same: samePlace, inputs: ["Accra", "Quito", "Helsinki", "Karachi", "Porto", "Montreal", "Brisbane", "Kampala", "Prague", "Jakarta", "Pune", "Marseille", "Valencia, Spain", "San Jose, Costa Rica", "Cordoba, Argentina", "Hyderabad, Pakistan", "Kuala Lumpur", "Varnholt", "Quessington", "Ardelia Bay"] },
};
/** Paid. Each question has one answer, written here first. A side is right when a result with a title and a link has it. */
const PAID = {
  search: { job: "web search", sides: [exa, tavily], valid: validResults, inputs: [["Which river flows through Budapest?", /danube/i], ["What is the tallest mountain in Africa?", /kilimanjaro/i], ["What is the default port of PostgreSQL?", /5432/], ["Which HTTP status code means too many requests?", /429/], ["In what year did Chandrayaan-3 land on the Moon?", /2023/]] },
};
const FILE = "data/pairs-results.json";
const all = existsSync(FILE) ? JSON.parse(readFileSync(FILE, "utf8")) : {};
const ask = viaProduck({ key: process.env.PRODUCK_API_KEY });
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
/** A service that is only busy, or a router that is down for a moment, says nothing about whether two services agree. */
async function patient(source, input) {
  for (let tries = 0; ; tries++) {
    try { return { value: await source.get(input, AbortSignal.timeout(15_000)) }; }
    catch (error) {
      if (tries < 4 && (error.waitSeconds || /Produck answered 5|timed? ?out/i.test(error.message))) { await sleep((error.waitSeconds ?? 5) * 1000 + 300); continue; }
      const none = !(error instanceof Failed) || /answered 404/.test(error.message);
      return none ? { none: error.message } : { failed: error.message };
    }
  }
}
if (process.argv[2] === "--paid") {
  const name = process.argv[3], { job, sides, valid, inputs } = PAID[name], runs = [];
  for (const [input, answer] of inputs) {
    const run = { input };
    for (const side of sides) {
      const source = side(ask);
      const results = await source.get(input, AbortSignal.timeout(20_000));
      const at = results.slice(0, 5).findIndex((r) => answer.test(`${r.title} ${r.url} ${r.text}`));
      run[source.name] = { right: valid(results) && at >= 0, results: results.length, withText: results.filter((r) => r.text).length, foundIn: results[at]?.url ?? null };
    }
    runs.push(run);
    console.log(JSON.stringify(run));
  }
  const names = sides.map((side) => side(ask).name);
  all[name] = { job, sides: names, testedAt: new Date().toISOString(), tried: runs.length, right: Object.fromEntries(names.map((n) => [n, runs.filter((r) => r[n].right).length])), runs };
  writeFileSync(FILE, `${JSON.stringify(all, null, 1)}\n`);
  process.exit();
}
await Promise.all((process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(ROUNDS)).map(async (name) => {
  const { job, sides, same, inputs } = ROUNDS[name];
  const runs = [];
  for (const input of inputs) {
    const [a, b] = await Promise.all(sides.map((side) => patient(side(ask), input)));
    const agree = a.none && b.none ? true : a.value && b.value ? same(a.value, b.value) : false;
    runs.push({ input, a, b, agree });
    console.log(agree ? "agree   " : "DISAGREE", name, JSON.stringify(input), JSON.stringify(a), JSON.stringify(b));
    await sleep(1300);
  }
  all[name] = { job, sides: sides.map((side) => side(ask).name), testedAt: new Date().toISOString(), tried: runs.length, agreed: runs.filter((r) => r.agree).length, runs };
}));
writeFileSync(FILE, `${JSON.stringify(all, null, 1)}\n`);
for (const [name, r] of Object.entries(all)) console.log(name, `${r.agreed ?? JSON.stringify(r.right)} of ${r.tried}`);
