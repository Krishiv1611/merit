import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { expect, it } from "vitest";

const PAGES = ["README.md", "docs/HOW-IT-WORKS.md", "docs/EVIDENCE.md", "docs/YOUR-OWN-APP.md", "workflows/README.md", "workflows/scripts/README.md", "workflows/check/README.md", "workflows/ask/README.md"];

it("says in the README what the raw runs say", () => {
  expect(execFileSync(process.execPath, ["scripts/evidence.mjs"], { encoding: "utf8" })).toContain("All of these match README.md.");
});
it("links to nothing that isn't there", () => {
  const titles = (text: string) => [...text.matchAll(/^#+ (.+)$/gm)].map((m) => m[1]!.toLowerCase().replace(/[^\w\s-]/g, "").trim().replace(/\s/g, "-"));
  const broken = PAGES.flatMap((page) => [...readFileSync(page, "utf8").matchAll(/\]\((?!https?:)([^)#]*)(?:#([^)]+))?\)/g)].filter(([, path, title]) => {
    const file = path ? join(dirname(page), path) : page;
    return !existsSync(file) || (title && !titles(readFileSync(file, "utf8")).includes(title));
  }).map((m) => `${page}: ${m[0]}`));
  expect(broken).toEqual([]);
});
