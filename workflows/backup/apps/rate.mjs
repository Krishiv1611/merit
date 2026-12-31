// What does something cost in another currency, right now? Usage: node rate.mjs USD INR 49
// Prints one line of JSON: {"from","to","rate","total","source"}
const [from, to, amount] = process.argv.slice(2);
const URL_ = process.env.PRODUCK_URL ?? "https://agentic.tryproduck.com/mcp";

export async function execute(code) {
  const res = await fetch(URL_, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json, text/event-stream", authorization: `Bearer ${process.env.PRODUCK_API_KEY}` },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "execute", arguments: { code } } }),
  });
  const text = await res.text();
  const line = text.startsWith("{") ? text : text.split("\n").find((l) => l.startsWith("data:")).slice(5);
  return JSON.parse(line).result.structuredContent.result;
}

const reply = await execute(`async () => produck.call({ route_id: "frankfurter:get:/rate/{base}/{quote}", path_params: { base: "${from}", quote: "${to}" } })`);
const rate = reply.body.rate;
console.log(JSON.stringify({ from, to, rate, total: Math.round(rate * amount * 100) / 100, source: "frankfurter" }));
