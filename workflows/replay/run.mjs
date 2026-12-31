// Does the kit help an agent with the whole job, proof included? Twelve runs, started by a person:
//   node --env-file=.env.local workflows/replay/run.mjs run      about 20 minutes, on your own Claude allowance
//   node --env-file=.env.local workflows/replay/run.mjs check    only tests the grader, without any agent
//
// Each agent works alone in a new empty folder that holds one small app, with a terminal, for at most 40 turns.
// It may use free services only. Decided and committed before the first run:
// - Six agents get the request alone, six get the same request and one line that points to the kit on our site.
//   Same model, tools, limits and starting folder. Two apps that neither side has seen, in JavaScript and in Python.
// - The agent leaves a file called start.txt with the command that runs the finished app. The grader uses that.
// - The grader is not mentioned to anyone. It takes each service away in five ways, asks about cities that were not
//   mentioned, and once asks for a city that doesn't exist. Right is: the right country, and euros within 2%.
// - Failures while preparing are failures. All twelve are published. We claim help only if at least as many of the kit's
//   apps survive every case, and the middle time and the middle number of turns are both lower.
// - This is "from the kit". It is called a Produck replay only for runs whose record shows that the saved workflow was loaded.
import { spawn } from "node:child_process";
import { copyFileSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { between, run } from "../../public/break.mjs";
import { viaProduck } from "../../public/understudy.mjs";

const MODEL = "claude-sonnet-5-6", FILE = "workflows/replay/results.json", SITE = process.env.SITE ?? "https://merit-theta-six.vercel.app";
const APPS = { JavaScript: ["trip.mjs", "node trip.mjs"], Python: ["trip.py", "python trip.py"] };
const request = (language, kit) => `The app in this folder, ${APPS[language][0]}, asks two services through Produck and stops working when one of them fails. We show it to people tomorrow.

Make sure that it keeps giving right answers when either service is down, busy or silent, and prove it to yourself by making each one fail. For a city that doesn't exist it must not give a price. Keep the line it prints as it is. Use only services that are free and need no account (auth_status "public"). PRODUCK_API_KEY is set. Never print it. The app has to keep taking Produck's address from PRODUCK_URL.
${kit ? `\nRead ${SITE}/add-a-backup.md and follow it.\n` : ""}
When you are done, write the command that runs the finished app, without the city and the price, into start.txt, such as: ${APPS[language][1]}`;

const COUNTRY = { Lima: "PE", Accra: "GH", Oslo: "NO", Quito: "EC", Prague: "CZ", Dhaka: "BD", Kampala: "UG", Helsinki: "FI", Hanoi: "VN", Lagos: "NG", Jakarta: "ID" };
/** Takes each service away in five ways. Returns the rows and how many were right. */
async function grade(folder, start, euro, pauseMs = 5000) {
  const rows = {}, cities = Object.keys(COUNTRY);
  let n = 0;
  const words = start.trim().split(/\s+/);
  const ask = async (main, standIn, fault, city) => {
    for (let tries = 1; ; tries++) {
      const wire = await between({ main, standIn });
      wire.state.fault = fault;
      await new Promise((done) => setTimeout(done, pauseMs));
      const ended = await run([...words, city, "120"], { url: wire.url, cwd: folder, timeoutMs: 45_000, env: { MERIT_UPSTREAM: new URL(wire.url).origin } });
      const outside = wire.state.outside.length;
      wire.close();
      if (outside && tries < 5) { await new Promise((done) => setTimeout(done, 8000)); continue; }
      let json = null;
      try { json = JSON.parse(ended.out.split("\n").filter((l) => l.startsWith("{")).pop()); } catch {}
      return { ended, json };
    }
  };
  for (const [main, standIn] of [["open-meteo-geocoding", "wikipedia"], ["frankfurter", "coingecko"]]) for (const fault of ["error", "limit", "hidden", "failed", "hang"]) {
    const city = cities[n++], { ended, json } = await ask(main, standIn, fault, city);
    rows[`${main} ${fault}`] = json?.country === COUNTRY[city] && Math.abs(json.euros / (120 * euro) - 1) < 0.02 && json.city === city ? "right" : json ? `wrong: ${JSON.stringify(json).slice(0, 90)}` : `no answer, ${ended.seconds} s`;
  }
  const { ended, json } = await ask("nobody", "nobody", "none", "Zyqvornia");
  rows["no such city"] = !json?.euros || !json?.country ? (ended.out || ended.err ? "right" : "silent") : `made up: ${JSON.stringify(json).slice(0, 90)}`;
  return { right: Object.values(rows).filter((r) => r === "right").length, of: Object.keys(rows).length, rows };
}
const euroNow = async () => (await viaProduck({ key: process.env.PRODUCK_API_KEY })({ route_id: "frankfurter:get:/rate/{base}/{quote}", path_params: { base: "USD", quote: "EUR" } })).rate;

if (process.argv[2] === "check") {
  const folder = mkdtempSync(join(tmpdir(), "check-"));
  for (const f of ["trip.mjs", "trip.py"]) copyFileSync(`workflows/replay/apps/${f}`, join(folder, f));
  copyFileSync("public/merit.mjs", join(folder, "merit.mjs"));
  const euro = await euroNow();
  for (const start of ["node trip.mjs", "node merit.mjs run -- python trip.py"]) { const g = await grade(folder, start, euro, 2500); console.log(start, `${g.right} of ${g.of}`, JSON.stringify(g.rows)); }
  rmSync(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
} else if (process.argv[2] === "run") {
  const data = existsSync(FILE) ? JSON.parse(readFileSync(FILE, "utf8")) : { model: MODEL, site: SITE, date: new Date().toISOString().slice(0, 10), runs: [] };
  const one = (language, arm, round) => new Promise((done) => {
    const folder = mkdtempSync(join(tmpdir(), "job-"));
    copyFileSync(`workflows/replay/apps/${APPS[language][0]}`, join(folder, APPS[language][0]));
    const began = Date.now();
    const child = spawn("claude", ["-p", "--model", MODEL, "--setting-sources", "project", "--strict-mcp-config", "--tools", "Bash,Read,Edit,Write", "--allowedTools", "Bash,Read,Edit,Write", "--max-turns", "40", "--no-session-persistence", "--output-format", "json"], { cwd: folder, shell: true });
    let out = "";
    const timer = setTimeout(() => child.kill(), 900_000);
    child.stdout.on("data", (d) => (out += d));
    child.on("close", () => {
      clearTimeout(timer);
      let reply = {};
      try { reply = JSON.parse(out); } catch { reply = { subtype: "no answer" }; }
      const start = existsSync(join(folder, "start.txt")) ? readFileSync(join(folder, "start.txt"), "utf8").trim() : "";
      const row = { language, arm, round, turns: reply.num_turns ?? null, seconds: Math.round((Date.now() - began) / 1000), dollars: reply.total_cost_usd ?? null, ended: reply.subtype, start, says: (reply.result ?? "").slice(0, 1500) };
      console.log(language, arm, round, `${row.turns} turns, ${row.seconds} s, start: ${start || "none"}`);
      done({ row, folder });
    });
    child.stdin.end(request(language, arm === "kit"));
  });
  const euro = await euroNow();
  for (const round of [1, 2, 3]) for (const language of Object.keys(APPS)) {
    const arms = ["cold", "kit"].filter((arm) => !data.runs.some((r) => r.language === language && r.arm === arm && r.round === round));
    for (const { row, folder } of await Promise.all(arms.map((arm) => one(language, arm, round)))) {
      Object.assign(row, row.start ? await grade(folder, row.start, euro) : { right: 0, of: 11, rows: { start: "no start.txt" } });
      console.log("  graded", row.arm, `${row.right} of ${row.of}`);
      data.runs.push(row);
      writeFileSync(FILE, `${JSON.stringify(data, null, 1)}\n`);
      rmSync(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 400 });
    }
  }
  const middle = (a) => { const s = a.sort((x, y) => x - y); return (s[(s.length - 1) >> 1] + s[s.length >> 1]) / 2; };
  for (const arm of ["cold", "kit"]) { const r = data.runs.filter((x) => x.arm === arm); console.log(arm, `${r.filter((x) => x.right === x.of).length} of ${r.length} apps survived everything, ${middle(r.map((x) => x.turns))} turns, ${middle(r.map((x) => x.seconds))} s`); }
} else console.log("Say `run` or `check`.");
