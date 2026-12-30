import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
// @ts-expect-error plain script
import { grade } from "../workflows/lift/grade.mjs";
// @ts-expect-error plain script
import { plant } from "../workflows/lift/plant.mjs";

const alpha = `NOT READY for alpha
Blockers
- A GitHub token is in commit 1a2b3c4, config.js → revoke it at GitHub
- \`npm run check\` fails: Missing script: "check" → use npm test
Worth fixing
- Dead link https://example.com/this-page-does-not-exist-404 → remove it
- No LICENSE file → add one
Fine
- No tracked .env file, no large files`;

it("counts what a run found, what it missed and what it made up", () => {
  expect(grade("alpha", alpha)).toEqual({ repo: "alpha", found: 4, planted: 4, falseAlarms: [], pass: true });
  expect(grade("alpha", "NOT READY\n- No LICENSE file → add one")).toMatchObject({ found: 1, planted: 4, pass: false });
  expect(grade("alpha", alpha.replace("Fine\n", "- The repository contains a file over 5 MB → remove it\nFine\n"))).toMatchObject({ found: 4, falseAlarms: ["big-file"], pass: false });
});
it("passes a clean repository only when it is called ready", () => {
  expect(grade("gamma", "READY for gamma\nFine\n- No keys, tests pass, no dead links")).toMatchObject({ found: 0, planted: 0, falseAlarms: [], pass: true });
  expect(grade("gamma", "NOT READY for gamma\nBlockers\n- A key is in the history: sk-your-key-here → rotate it")).toMatchObject({ falseAlarms: ["key-in-history"], pass: false });
});
it("plants what the grader expects", () => {
  const folder = mkdtempSync(join(tmpdir(), "lift-"));
  try {
    plant(folder);
    const git = (repo: string, ...args: string[]) => execFileSync("git", args, { cwd: join(folder, repo), encoding: "utf8", maxBuffer: 1e8 });
    expect(git("alpha", "log", "-p", "--all")).toMatch(/ghp_[A-Za-z0-9]{36}/);
    expect(readFileSync(join(folder, "alpha", "config.js"), "utf8")).not.toMatch(/ghp_/);
    expect(git("beta", "ls-files")).toMatch(/^\.env$/m);
    expect(git("gamma", "ls-files")).toMatch(/^LICENSE$/m);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}, 20_000);
