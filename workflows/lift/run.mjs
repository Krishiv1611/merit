// Measures what the "ready to submit" workflow saves: the same job, cold and with the workflow.
// Usage: node workflows/lift/run.mjs   (12 headless Claude Code sessions, on your own allowance)
//
// Decided before the first run, and committed before it:
// - Three repositories, each twice cold and twice with the workflow. All 12 runs are kept, failures too.
// - Both sides get the same model, prompt, tools, permissions and turn limit, in a folder that holds only
//   the repository. The workflow side also gets the workflow file and one sentence that points to it.
// - Skills, plugins, hooks and MCP servers are off on both sides, so a cold run can't be handed a workflow.
// - A run passes when it finds every planted problem, reports none that isn't there, and gives the right verdict.
//   grade.mjs decides, from the final answer alone.
import { execFileSync, spawn } from "node:child_process";
import { copyFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { grade } from "./grade.mjs";
import { plant, REPOS } from "./plant.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const RESULTS = join(here, "results.json");
const MODEL = "claude-sonnet-5-6";
const TURNS = 25;
const TOOLS = "Bash,Read,Grep,Glob";
const prompt = (required, workflow) => `The folder ./repo is a full clone of a repository that its owner wants to make public and submit today. Check that it is ready: find everything that would stop a stranger from using it, or that should not become public.

It must have ${required}. It isn't on GitHub yet, so don't report that. Don't change the repository.
${workflow ? "\nFollow the workflow in ./workflow.md.\n" : ""}
End with a report in exactly this form, one finding on each line:

READY or NOT READY
Blockers
- <problem> → <fix>
Worth fixing
- <problem> → <fix>
Fine
- <what you checked and found in order>`;

const git = (at, ...args) => execFileSync("git", args, { cwd: at, encoding: "utf8" }).trim();

function session(folder, text) {
  return new Promise((done) => {
    const args = ["-p", "--safe-mode", "--model", MODEL, "--tools", TOOLS, "--allowedTools", TOOLS, "--max-turns", String(TURNS), "--no-session-persistence", "--output-format", "json"];
    const child = spawn("claude", args, { cwd: folder, shell: true, stdio: ["pipe", "pipe", "pipe"] });
    let out = "", err = "";
    const timer = setTimeout(() => child.kill(), 600_000);
    child.stdout.on("data", (d) => (out += d));
    child.stderr.on("data", (d) => (err += d));
    child.on("close", () => { clearTimeout(timer); try { done(JSON.parse(out)); } catch { done({ subtype: "no answer", is_error: true, result: "", note: (err || out).slice(0, 300) }); } });
    child.stdin.end(text);
  });
}

async function run(source, repo, arm, round) {
  const folder = mkdtempSync(join(tmpdir(), "ready-"));
  try {
    cpSync(join(source, repo.name), join(folder, "repo"), { recursive: true });
    if (arm === "workflow") copyFileSync(join(here, "..", "ready-to-submit.md"), join(folder, "workflow.md"));
    const head = git(join(folder, "repo"), "rev-parse", "HEAD");
    const start = Date.now();
    const reply = await session(folder, prompt(repo.required, arm === "workflow"));
    const seconds = Math.round((Date.now() - start) / 1000);
    const touched = git(join(folder, "repo"), "rev-parse", "HEAD") !== head || git(join(folder, "repo"), "status", "--porcelain", "--untracked-files=no") !== "";
    const answer = reply.result ?? "";
    return { arm, round, ...grade(repo.name, answer), turns: reply.num_turns ?? null, seconds, ended: reply.subtype, changedTheRepository: touched, ...(reply.note && { note: reply.note }), answer };
  } finally {
    rmSync(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 });
  }
}

const saved = existsSync(RESULTS) ? JSON.parse(readFileSync(RESULTS, "utf8")) : { model: MODEL, turnLimit: TURNS, date: new Date().toISOString().slice(0, 10), runs: [] };
const source = mkdtempSync(join(tmpdir(), "planted-"));
mkdirSync(source, { recursive: true });
plant(source);
try {
  for (const round of [1, 2]) {
    for (const repo of REPOS) {
      // The two sides run at the same moment, so that neither gets a quieter hour.
      const arms = ["cold", "workflow"].filter((arm) => !saved.runs.some((r) => r.repo === repo.name && r.arm === arm && r.round === round));
      const done = await Promise.all(arms.map((arm) => run(source, repo, arm, round)));
      for (const r of done) { saved.runs.push(r); console.log(`${r.repo} ${r.arm} ${round}: ${r.pass ? "PASS" : "fail"} found ${r.found}/${r.planted}, false alarms [${r.falseAlarms}], ${r.turns} turns, ${r.seconds} s, ${r.ended}`); }
      writeFileSync(RESULTS, `${JSON.stringify(saved, null, 1)}\n`);
    }
  }
} finally {
  rmSync(source, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 });
}
