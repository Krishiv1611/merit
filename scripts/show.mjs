// Saves what the page starts from: one real performance for each preset city, and one real audition. Free services only.
// Usage: with `pnpm dev --port 3210` running, node scripts/show.mjs [http://localhost:3210]
import { writeFileSync } from "node:fs";
const base = process.argv[2] ?? "http://localhost:3210";
const post = async (path, body) => (await fetch(base + path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) })).json();
const saved = {};
for (const city of ["Mumbai", "Tokyo", "Nairobi", "Paris", "São Paulo", "New York"]) {
  const { place, rate, price, currency } = await post("/api/show", { city, pulled: [] });
  if (place.by !== "main" || (rate && rate.by !== "main")) throw new Error(`${city}: the main services have to answer. ${JSON.stringify({ place, rate }).slice(0, 300)}`);
  const entry = ({ value, service, at }) => ({ value, service, at });
  saved[`place:${JSON.stringify(city)}`] = entry(place);
  if (rate) saved[`rate:${JSON.stringify({ from: "USD", to: currency })}`] = entry(rate);
  console.log(city, currency, price);
}
writeFileSync("data/show.json", `${JSON.stringify(saved, null, 1)}\n`);
const at = new Date().toISOString();
const { result } = await post("/mcp", { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "audition", arguments: { want: "Country", kind: "City", known: [["Jaipur", "India"], ["Osaka", "Japan"], ["Lyon", "France"]] } } });
if (result.isError) throw new Error(result.content[0].text);
const { winner, backup, others, why } = JSON.parse(result.content[0].text);
const plain = (c) => c && { name: c.name, route: c.route, verdict: c.verdict, said: c.said ?? [], why: c.why ?? "" };
writeFileSync("data/audition.json", `${JSON.stringify({ at, held: { winner: plain(winner), backup: backup && { name: backup.name, route: backup.route, checks: backup.checks }, others: others.map(plain), why } }, null, 1)}\n`);
console.log([winner, ...others].map((c) => `${c?.name}: ${c?.said?.map((s) => s.answer).join("/") || c?.why}`).join("\n"), "\nbackup:", backup?.name);
