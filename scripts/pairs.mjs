// Asks both sides of a pair the same questions at the same moment and keeps every result, disagreements included.
// Usage: node --env-file=.env.local scripts/pairs.mjs [rate] [place]      (free services only)
// The questions were committed before each run. The first round of cities got 17 of 20: a bug with old country codes
// (Hanoi), and two names that several countries share (Valencia, San Jose). It is kept in the results as "place, first round".
// After the fixes, a new round of cities was written down and run once. Shared names now need the country.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { Failed, viaProduck } from "../public/understudy.mjs";
import { coingecko, frankfurter, geocoding, samePlace, sameRate, wikipedia } from "../lib/pairs.mjs";

const ROUNDS = {
  rate: { job: "exchange rate", sides: [frankfurter, coingecko], same: sameRate, inputs: ["USD INR", "EUR INR", "GBP JPY", "USD BRL", "EUR GBP", "CHF SEK", "AUD NZD", "USD ZAR", "EUR PLN", "USD KRW", "SGD MYR", "USD EGP"].map((p) => ({ from: p.slice(0, 3), to: p.slice(4) })) },
  // The last three don't exist. The right answer for them is no answer, from both.
  place: { job: "country of a city", sides: [geocoding, wikipedia], same: samePlace, inputs: ["Accra", "Quito", "Helsinki", "Karachi", "Porto", "Montreal", "Brisbane", "Kampala", "Prague", "Jakarta", "Pune", "Marseille", "Valencia, Spain", "San Jose, Costa Rica", "Cordoba, Argentina", "Hyderabad, Pakistan", "Kuala Lumpur", "Varnholt", "Quessington", "Ardelia Bay"] },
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
for (const [name, r] of Object.entries(all)) console.log(name, `${r.agreed} of ${r.tried}`);
