// Answers a question from the web. Usage: node ask.mjs "Which river flows through Budapest?"
// Finds pages with Exa and reads them with Firecrawl until one answers, three at most. It has no backup for either.
// Both cost credits, about half a credit a call.
const question = process.argv[2] ?? "Which river flows through Budapest?";

async function produck(request) {
  const response = await fetch("https://agentic.tryproduck.com/mcp", {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json, text/event-stream", authorization: `Bearer ${process.env.PRODUCK_API_KEY}` },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "execute", arguments: { code: `async () => produck.call(${JSON.stringify(request)})` } } }),
  });
  return (await response.json()).result.structuredContent.result?.body ?? {};
}

// The sentence that shares the most words with the question, and isn't a question itself.
// One that begins with "It" says nothing once it stands alone. No model is asked.
const words = [...new Set(question.toLowerCase().match(/\p{L}{4,}/gu))].filter((w) => !["which", "what", "when", "where", "does"].includes(w));
const score = (s) => words.filter((w) => s.toLowerCase().includes(w)).length;
const best = (text) => text.replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/[*_#>|`]/g, " ").split(/(?<=[.!?])\s+|\n+/).map((s) => s.replace(/\s+/g, " ").trim()).filter((s) => s.length > 30 && s.length < 400 && !s.endsWith("?") && !/^(it|its|this|that|these|those|they|he|she)\b/i.test(s)).sort((a, b) => score(b) - score(a))[0] ?? "";

const { results } = await produck({ route_id: "exa:post:/search", body: { query: question } });
for (const { title, url } of results.slice(0, 3)) {
  const { data } = await produck({ route_id: "firecrawl:post:/scrape", body: { url, formats: ["markdown"] } });
  // Some pages can't be read. That is no reason to stop.
  if (!data?.markdown) continue;
  const answer = best(data.markdown);
  // Half of the question's words have to be in it.
  if (score(answer) < words.length / 2) continue;
  console.log(`From “${title}”, ${url}`);
  console.log(`“${answer}”`);
  process.exit(0);
}
throw new Error("none of the first three pages answers that");
