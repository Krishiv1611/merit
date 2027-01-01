// Answers a question from the web. Usage: node ask.mjs "Which river flows through Budapest?"
// Finds three pages with Exa, reads them with Firecrawl, and quotes the sentence that fits the question and that the
// other pages agree with. It has no backup for either. Both cost credits, about half a credit a call.
const question = process.argv[2] ?? "Which river flows through Budapest?";

async function produck(request) {
  const response = await fetch("https://agentic.tryproduck.com/mcp", {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json, text/event-stream", authorization: `Bearer ${process.env.PRODUCK_API_KEY}` },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "execute", arguments: { code: `async () => produck.call(${JSON.stringify(request)})` } } }),
  });
  return (await response.json()).result.structuredContent.result?.body ?? {};
}

const DULL = new Set("about above after also among been before being below between both could does during each every first from have having here into just like made many more most much near only other over same some such than that their them then there these they this those through under until upon very were what when where which while will with within would your".split(" "));
const words = (s) => [...new Set((s.toLowerCase().match(/\p{L}{4,}/gu) ?? []).filter((w) => !DULL.has(w)))];
const row = (s) => ` ${(s.toLowerCase().match(/[\p{L}\d]+/gu) ?? []).join(" ")} `;
const asked = words(question), order = row(question).trim().split(" ");
/** How many of the question's words are in it, and how many of them in a row. */
const shared = (s) => asked.filter((w) => s.toLowerCase().includes(w)).length;
const inARow = (s) => { for (let n = order.length; n > 1; n--) for (let i = 0; i + n <= order.length; i++) if (row(s).includes(` ${order.slice(i, i + n).join(" ")} `)) return n; return 0; };
/** Sentences that could answer. A question is no answer, and "It is the largest" says nothing once it stands alone. */
const candidates = (text) => text.replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/[*_#>|`]/g, " ").split(/(?<=[.!?])\s+|\n+/).map((s) => s.replace(/\s+/g, " ").trim())
  .filter((s) => s.length > 30 && s.length < 400 && !s.endsWith("?") && !/^(it|its|this|that|these|those|they|he|she)\b|\b(it|they|he|she) (is|was|are|were)\b/i.test(s) && shared(s) >= asked.length / 2);

const { results } = await produck({ route_id: "exa:post:/search", body: { query: question } });
// Some pages can't be read. That is no reason to stop.
const pages = await Promise.all(results.slice(0, 3).map(async ({ title, url }) => ({ title, url, sentences: candidates((await produck({ route_id: "firecrawl:post:/scrape", body: { url, formats: ["markdown"] } })).data?.markdown ?? "") })));
// A word gets a vote from each page that uses it in such a sentence. No model is asked.
const votes = {};
for (const { sentences } of pages) for (const w of words(sentences.join(" "))) votes[w] = (votes[w] ?? 0) + 1;
const worth = (s) => { const own = words(s).filter((w) => !asked.includes(w)); return shared(s) / asked.length + inARow(s) / order.length + own.reduce((n, w) => n + votes[w] - 1, 0) / (own.length + 3); };
const [best] = pages.flatMap(({ title, url, sentences }) => sentences.map((s) => ({ title, url, s, worth: worth(s) }))).sort((a, b) => b.worth - a.worth);
if (!best) throw new Error("none of the first three pages answers that");
console.log(`From “${best.title}”, ${best.url}`);
console.log(`“${best.s}”`);
