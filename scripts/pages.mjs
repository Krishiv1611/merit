// Second round for reading a web page: ten new pages, Tavily and Firecrawl, once each. 20 paid calls.
// Usage: node --env-file=.env.local scripts/pages.mjs
// Written down before the first call: each sentence was found in the text of the real page first, outside its headings,
// because in the first round a question asked for a heading that both services leave out. A service passes with
// 9 of 10. A call is never repeated, a call without an answer counts as wrong, and two of those end the round.
import { readFileSync, writeFileSync } from "node:fs";
import { viaProduck } from "../public/understudy.mjs";
const PAGES = [
  ["https://www.gutenberg.org/about/", "free eBooks"], ["https://www.sqlite.org/whentouse.html", "does not compete with client/server databases"],
  ["https://curl.se/docs/copyright.html", "Permission to use, copy, modify, and distribute this software"], ["https://12factor.net/config", "strict separation of config from code"],
  ["https://www.unicode.org/standard/WhatIsUnicode.html", "unique number for every character"], ["https://www.eff.org/about", "civil liberties in the digital world"],
  ["https://www.json.org/json-en.html", "lightweight data-interchange format"], ["https://www.debian.org/social_contract", "Our priorities are our users and free software"],
  ["https://www.mozilla.org/en-US/about/manifesto/", "integral part of modern life"], ["https://en.wikipedia.org/wiki/Understudy", "learns the lines"],
];
const READ = {
  Tavily: [(url) => ({ route_id: "tavily:post:/extract", body: { urls: [url] } }), (b) => b.results?.[0]?.raw_content],
  Firecrawl: [(url) => ({ route_id: "firecrawl:post:/scrape", body: { url, formats: ["markdown"] } }), (b) => b.data?.markdown],
};
// Links and emphasis are taken out of the Markdown, so that only the words count.
const words = (s) => (s ?? "").replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/[*_`#>\\[\]]/g, "").replace(/\s+/g, " ").toLowerCase();
const ask = viaProduck({ key: process.env.PRODUCK_API_KEY });
const data = JSON.parse(readFileSync("data/cast.json", "utf8"));
if (data.pageAgain) throw new Error("This round was already run.");
const rows = [];
let lost = 0;
for (const [input, want] of PAGES) {
  const row = { input, want };
  for (const [name, [request, text]] of Object.entries(READ)) {
    if (lost >= 2) { row[name] = { right: false, failed: "not asked: the round had ended" }; continue; }
    const began = Date.now();
    try { const said = text(await ask(request(input), AbortSignal.timeout(25_000))); row[name] = { right: words(said).includes(want.toLowerCase()), characters: said?.length ?? 0, ms: Date.now() - began }; }
    catch (error) { lost++; row[name] = { right: false, failed: error.message, ms: Date.now() - began }; }
  }
  rows.push(row);
  console.log(input, Object.keys(READ).map((n) => `${n}:${row[n].right ? "right" : row[n].failed ?? "WRONG"}`).join("  "));
}
data.pageAgain = rows; data.pageAgainAt = new Date().toISOString();
writeFileSync("data/cast.json", `${JSON.stringify(data, null, 1)}\n`);
console.log(Object.keys(READ).map((n) => `${n} ${rows.filter((r) => r[n].right).length}/10`).join(", "), "| no answer:", lost);
