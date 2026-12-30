// Repeats the exam from saved replies: `pnpm exam`. Add --live to call services that aren't saved yet (uses credits).
import { spawnSync } from "node:child_process";
const live = process.argv.includes("--live");
const run = spawnSync("pnpm", ["exec", "vitest", "run", "--disable-console-intercept"], { stdio: "inherit", shell: true, env: { ...process.env, EXAM: "1", ...(live && { LIVE: "1" }) } });
process.exit(run.status ?? 1);
