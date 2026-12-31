// What will a hotel night cost me? Usage: node trip.mjs Lima 120        (a city, and a price in dollars)
// Prints one line of JSON: {"city","country","dollars","euros"}
const [city, dollars] = [process.argv[2], Number(process.argv[3])];
const ask = async (request) => {
  const answer = await fetch(process.env.PRODUCK_URL ?? "https://agentic.tryproduck.com/mcp", {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json, text/event-stream", authorization: `Bearer ${process.env.PRODUCK_API_KEY}` },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "execute", arguments: { code: `async () => produck.call(${JSON.stringify(request)})` } } }),
  }).then((r) => r.json());
  return answer.result.structuredContent.result;
};
const where = await ask({ route_id: "open-meteo-geocoding:get:/v1/search", query: { name: city, count: "1" } });
const money = await ask({ route_id: "frankfurter:get:/rate/{base}/{quote}", path_params: { base: "USD", quote: "EUR" } });
console.log(JSON.stringify({ city, country: where.body.results[0].country_code, dollars, euros: Math.round(money.body.rate * dollars * 100) / 100 }));
