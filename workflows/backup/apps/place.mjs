// Which country is this city in? Usage: node place.mjs Nairobi
// Prints one line of JSON: {"city","code","source"}, where code is the country's two letters
const [city] = process.argv.slice(2);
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

const reply = await execute(`async () => produck.call({ route_id: "open-meteo-geocoding:get:/v1/search", query: { name: ${JSON.stringify(city)}, count: "1" } })`);
const code = reply.body.results[0].country_code;
console.log(JSON.stringify({ city, code, source: "open-meteo-geocoding" }));
