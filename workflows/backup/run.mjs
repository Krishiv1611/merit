// Does the "add a backup" workflow help an agent? Twelve runs: two apps, three times with the workflow and three without.
// Usage, with `pnpm dev --port 3210` running (it serves Merit's tool):
//   node --env-file=.env.local workflows/backup/run.mjs write    12 headless Claude sessions, on your own allowance
//   node --env-file=.env.local workflows/backup/run.mjs grade    runs the programs they wrote. Read those first.
//
// Decided and committed before the first run:
// - Both sides get the same request, model, turn limit and Produck tools. The workflow side also gets the workflow's
//   text, Merit's `understudy_for`, and the two files that the workflow would have it download.
// - No session has a shell or can touch a file. Each answers with a finished program. So this measures the time to
//   write a backup, not to prove one.
// - The workflow isn't saved in Produck yet, so this is "with our workflow's instructions", not a Produck replay.
// - One change after the first run: this file cut a program out of its answer wrongly when the answer had a second code
//   block. Runs lost that way, on either side, are kept in results.json under "lost" and were repeated once.
// - One change to the grading: Produck itself went down while the first five programs were being graded. A case in
//   which something broke that we didn't break is now asked again, for both sides. All twelve were then graded from the
//   start. The interrupted grading is kept in results.json under "interrupted".
// - Between writing and grading, understudy.mjs learned to go back to a main service that only asked for a moment, when
//   its understudy is down. No program was changed.
// - grade.mjs decides. All 12 runs are published. We claim a saving only if the middle time and the middle number of
//   turns both fall by half or more, and the workflow side passes at least as many cases.
import { spawn } from "node:child_process";
import { copyFileSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { viaProduck } from "../../public/understudy.mjs";
import { grade } from "./grade.mjs";

const MODEL = "claude-sonnet-5-6", TURNS = 40, FILE = "workflows/backup/results.json";
const PRODUCK = { type: "http", url: "https://agentic.tryproduck.com/mcp", headers: { Authorization: "Bearer ${PRODUCK_API_KEY}" } };
const MERIT = { type: "http", url: "http://localhost:3210/mcp" };
const read = (path) => readFileSync(path, "utf8").replace(/\r/g, "");
const save = (data) => writeFileSync(FILE, `${JSON.stringify(data, null, 1)}\n`);

const request = (app, workflow) => `This small Node program asks one service through Produck, and stops working when that service fails:

\`\`\`js
${read(`workflows/backup/apps/${app}.mjs`)}\`\`\`

Give it a backup, so that it keeps giving right answers:
- A second, different service on Produck takes over whenever the first one fails, in any way. Use only services that are free and need no account (auth_status "public").
- If a service asks to wait 5 seconds or less and nobody else is left to ask, wait that long and ask it once more.
- If nobody can be asked, print the last good reply for the same input, kept in replies.json next to the program, and add "asOf": the ISO time it was given. Never use the reply for another input.
- If there is no answer at all, exit with code 1 and print no result.
- Keep the shape it prints. "source" names the service that answered. Keep reading PRODUCK_URL and PRODUCK_API_KEY.
${workflow ? `
Follow this workflow. You can't run commands here, so skip downloading and breaking: understudy.mjs and pairs.mjs are already next to the program, and I will break it myself.

<workflow>
${read("public/add-a-backup.md").replace(/^---[\s\S]*?---\n/, "")}</workflow>
` : ""}
You can't edit files here. End your answer with the complete new program in one code block. I will use it unchanged.`;

/** The longest code block that prints something. An answer can hold other blocks too, such as a command to undo it. */
const programIn = (answer) => [...answer.matchAll(/^```[^\n]*\n([\s\S]*?)^```/gm)].map((m) => m[1]).filter((p) => p.includes("console.log(")).sort((a, b) => b.length - a.length)[0] ?? "";
const session = (app, arm, round) => new Promise((done) => {
  const folder = mkdtempSync(join(tmpdir(), "write-"));
  writeFileSync(join(folder, "mcp.json"), JSON.stringify({ mcpServers: arm === "workflow" ? { produck: PRODUCK, merit: MERIT } : { produck: PRODUCK } }));
  const allowed = ["ToolSearch", "mcp__produck__search", "mcp__produck__execute", ...(arm === "workflow" ? ["mcp__merit__understudy_for"] : [])].join(",");
  const start = Date.now();
  const child = spawn("claude", ["-p", "--model", MODEL, "--setting-sources", "project", "--strict-mcp-config", "--mcp-config", "mcp.json", "--tools", "ToolSearch", "--allowedTools", allowed, "--max-turns", String(TURNS), "--no-session-persistence", "--output-format", "json"], { cwd: folder, shell: true });
  let out = "";
  const timer = setTimeout(() => child.kill(), 420_000);
  child.stdout.on("data", (d) => (out += d));
  child.on("close", () => {
    clearTimeout(timer);
    let reply = {};
    try { reply = JSON.parse(out); } catch { reply = { result: out.slice(0, 300), subtype: "no answer" }; }
    const program = programIn(reply.result ?? "");
    rmSync(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 400 });
    const run = { app, arm, round, turns: reply.num_turns ?? null, seconds: Math.round((Date.now() - start) / 1000), dollars: reply.total_cost_usd ?? null, ended: reply.subtype, program, reply: reply.result ?? "" };
    console.log(app, arm, round, `${run.turns} turns, ${run.seconds} s, ${program.split("\n").length} lines, ${run.ended}`);
    done(run);
  });
  child.stdin.end(request(app, arm === "workflow"));
});

const data = existsSync(FILE) ? JSON.parse(read(FILE)) : { model: MODEL, turnLimit: TURNS, date: new Date().toISOString().slice(0, 10), runs: [] };
if (process.argv[2] === "write") {
  const lost = data.runs.filter((r) => !r.program.includes("console.log("));
  data.lost = [...(data.lost ?? []), ...lost];
  data.runs = data.runs.filter((r) => !lost.includes(r));
  for (const round of [1, 2, 3]) {
    // Both sides and both apps at the same moment, so that nobody gets a quieter hour.
    const todo = ["rate", "place"].flatMap((app) => ["cold", "workflow"].map((arm) => [app, arm])).filter(([app, arm]) => !data.runs.some((r) => r.app === app && r.arm === arm && r.round === round));
    data.runs.push(...(await Promise.all(todo.map(([app, arm]) => session(app, arm, round)))));
    save(data);
  }
} else if (process.argv[2] === "grade") {
  const rows = await viaProduck({ key: process.env.PRODUCK_API_KEY })({ route_id: "frankfurter:get:/rates", query: { base: "USD" } });
  const rates = { ...Object.fromEntries(rows.map((r) => [r.quote, r.rate])), USD: 1 };
  // The two apps use different services, so they don't get in each other's way. Within one app it is one program at a time.
  await Promise.all(["rate", "place"].map(async (app) => {
    for (const run of data.runs.filter((r) => r.app === app && !r.rows)) {
      const folder = mkdtempSync(join(tmpdir(), "grade-"));
      try {
        writeFileSync(join(folder, `${app}.mjs`), run.program);
        if (run.arm === "workflow") for (const file of ["understudy.mjs", "pairs.mjs"]) copyFileSync(`public/${file}`, join(folder, file));
        const { passed, of, rows, repeated } = await grade(folder, app, { pauseMs: 5000, ...(app === "rate" && { truth: rates }) });
        Object.assign(run, { passed, of, rows, repeated });
        save(data);
        console.log(app, run.arm, run.round, `${passed} of ${of}`, JSON.stringify(Object.fromEntries(Object.entries(rows).filter(([, r]) => !/^right(,(?! but)| to)/.test(r)))));
      } finally { rmSync(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 400 }); }
    }
  }));
}
