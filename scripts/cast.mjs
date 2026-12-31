// Asks Exa, Tavily and Firecrawl the same 15 searches and the same 12 pages, once each: 81 paid calls.
// Usage: node --env-file=.env.local scripts/cast.mjs      (stops after two failures in all, never repeats a call)
// The questions and what counts as right were committed before the first call.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { viaProduck } from "../public/understudy.mjs";

const SEARCHES = [
  ["What is the tallest building in the world?", /burj khalifa/i], ["What is the capital of Australia?", /canberra/i], ["Who painted Girl with a Pearl Earring?", /vermeer/i],
  ["Which element has atomic number 79?", /\bgold\b/i], ["Who wrote the novel The White Tiger?", /adiga/i], ["In which year was Rust 1.0 released?", /2015/],
  ["What is the default port of Redis?", /6379/], ["Who is called the father of the Indian space program?", /sarabhai/i], ["What does HTTP status 504 mean?", /gateway time-?\s?out/i],
  ["What is the currency of Vietnam?", /\bdong\b|đồng/i], ["What is the longest river in India?", /gang(a|es)/i], ["Who invented the World Wide Web?", /berners-lee/i],
  ["Which planet has a moon called Titan?", /saturn/i], ["Who was the first woman to win a Nobel Prize?", /curie/i], ["Under which licence is the Linux kernel published?", /\bGPL|general public licen[sc]e/i],
];
const PAGES = [
  ["https://example.com/", "Example Domain"], ["https://www.iana.org/help/example-domains", "RFC 2606"], ["https://nodejs.org/en/about", "event-driven JavaScript runtime"],
  ["https://www.postgresql.org/about/", "object-relational database system"], ["https://peps.python.org/pep-0020/", "Explicit is better than implicit"], ["https://www.gnu.org/philosophy/free-sw.en.html", "free speech"],
  ["https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Status/429", "Too Many Requests"], ["https://www.sqlite.org/about.html", "serverless"], ["https://semver.org/", "incompatible API changes"],
  ["https://docs.python.org/3/library/json.html", "JavaScript Object Notation"], ["https://en.wikipedia.org/wiki/Rubber_duck_debugging", "The Pragmatic Programmer"], ["https://opensource.org/license/mit", "WITHOUT WARRANTY OF ANY KIND"],
];
const list = (b) => b.results ?? b.data?.web ?? b.data ?? b.web ?? [];
const SERVICES = {
  search: { Exa: (query) => ["exa:post:/search", { query }], Tavily: (query) => ["tavily:post:/search", { query }], Firecrawl: (query) => ["firecrawl:post:/search", { query, limit: 10 }] },
  page: { Exa: (url) => ["exa:post:/contents", { urls: [url], text: true }], Tavily: (url) => ["tavily:post:/extract", { urls: [url] }], Firecrawl: (url) => ["firecrawl:post:/scrape", { url, formats: ["markdown"] }] },
};
const pageText = (b) => b.data?.markdown ?? b.results?.[0]?.raw_content ?? b.results?.[0]?.text ?? "";
const plain = (s) => s.replace(/[*_`#>\\[\]()|]/g, " ").replace(/\s+/g, " ").toLowerCase();

const ask = viaProduck({ key: process.env.PRODUCK_API_KEY });
const FILE = "data/cast.json", RAW = "council/r6/raw.json";
const out = existsSync(FILE) ? JSON.parse(readFileSync(FILE, "utf8")) : { testedAt: new Date().toISOString(), search: [], page: [] };
const raw = existsSync(RAW) ? JSON.parse(readFileSync(RAW, "utf8")) : {};
let calls = 0, failures = 0;
const save = () => { mkdirSync("council/r6", { recursive: true }); writeFileSync(FILE, `${JSON.stringify(out, null, 1)}\n`); writeFileSync(RAW, JSON.stringify(raw)); };
for (const [job, questions] of [["search", SEARCHES], ["page", PAGES]]) for (const [input, want] of questions) {
  if (out[job].some((r) => r.input === input)) continue;
  const row = { input, want: want instanceof RegExp ? want.source : want };
  for (const [name, request] of Object.entries(SERVICES[job])) {
    if (failures >= 2) { save(); throw new Error(`Stopped after ${failures} failures and ${calls} calls.`); }
    const [route_id, body] = request(input);
    calls++;
    const start = Date.now();
    try {
      const reply = await ask({ route_id, body }, AbortSignal.timeout(25_000));
      raw[route_id] ??= reply;
      if (job === "search") {
        const results = list(reply), at = results.slice(0, 5).findIndex((r) => want.test(`${r.title} ${r.url} ${r.content ?? r.description ?? r.snippet ?? r.text ?? ""}`));
        row[name] = { right: at >= 0, results: results.length, foundIn: results[at]?.url ?? null, ms: Date.now() - start };
      } else { const text = pageText(reply); row[name] = { right: plain(text).includes(plain(want)), characters: text.length, ms: Date.now() - start }; }
    } catch (error) { failures++; row[name] = { right: false, failed: error.message, ms: Date.now() - start }; }
  }
  out[job].push(row); save();
  console.log(job, input.slice(0, 60), Object.keys(SERVICES[job]).map((n) => `${n}:${row[n].right ? "right" : row[n].failed ?? "WRONG"}`).join("  "));
}
for (const job of ["search", "page"]) console.log(job, Object.keys(SERVICES[job]).map((n) => `${n} ${out[job].filter((r) => r[n].right).length}/${out[job].length}`).join(", "));
console.log(calls, "calls,", failures, "failures");
