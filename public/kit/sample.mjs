// What does something cost in rupees, and where is that city? Usage: node sample.mjs Nairobi 49
// Asks two services through Produck, whose address is written in below. It has no backup for either.
const [city = "Nairobi", dollars = "49"] = process.argv.slice(2);

async function produck(request) {
  const response = await fetch("https://agentic.tryproduck.com/mcp", {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json, text/event-stream", authorization: `Bearer ${process.env.PRODUCK_API_KEY}` },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "execute", arguments: { code: `async () => produck.call(${JSON.stringify(request)})` } } }),
  });
  return (await response.json()).result.structuredContent.result.body;
}

const [place] = (await produck({ route_id: "open-meteo-geocoding:get:/v1/search", query: { name: city, count: "1" } })).results;
const { rate } = await produck({ route_id: "frankfurter:get:/rate/{base}/{quote}", path_params: { base: "USD", quote: "INR" } });
if (!rate) throw new Error("no rate");
console.log(`${place.name} is in ${place.country}. ${dollars} dollars there are ${(rate * dollars).toFixed(2)} rupees.`);
