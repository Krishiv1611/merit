// Records the sample runs shown for free on the home page. Uses about 12 service calls.
// Start the app first, then: node scripts/record-samples.mjs http://localhost:3210
import { writeFileSync } from "node:fs";

const base = process.argv[2] ?? "http://localhost:3210";
const samples = [["Notion", "notion.com"], ["Cred", "cred.club"], ["Linear", "linear.app"]];

async function run(path, body) {
  const response = await fetch(base + path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const events = (await response.text()).trim().split("\n").map((line) => JSON.parse(line));
  const last = events.at(-1);
  if (!response.ok || last.type !== "done") throw new Error(`${path} ${JSON.stringify(last)}`);
  return events;
}

const saved = [];
for (const [company, website] of samples) {
  const recordedAt = new Date().toISOString();
  const tryout = await run("/api/tryout", { company, website });
  const { winner, backup } = tryout.at(-1);
  if (!winner) throw new Error(`No winner for ${company}, so there is nothing to take out.`);
  const takeout = await run("/api/takeout", { company, website, takenOut: winner, backup });
  saved.push({ company, website, recordedAt, tryout, takeout });
  console.log(company, "winner", winner, "| backup", backup, "| after takeout", takeout.at(-1).winner);
}
writeFileSync(new URL("../data/saved-runs.json", import.meta.url), `${JSON.stringify(saved, null, 1)}\n`);
