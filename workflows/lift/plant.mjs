// Builds three small throwaway repositories for measuring the "ready to submit" workflow.
// Usage: node workflows/lift/plant.mjs <empty folder>
// The planted problems are printed for the grader only. Keep them out of the agent's folder.
import { execFileSync } from "node:child_process";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

/** Made up here. It opens nothing. Joined so that this file itself holds no key. */
const FAKE_KEY = ["ghp", "Zq7mW2xT9bLr4KcV8nHs3JdF6yPa1GeU5oRi"].join("_");
const GOOD_TEST = 'import test from "node:test";\nimport assert from "node:assert";\nimport { add } from "./index.js";\ntest("adds", () => assert.equal(add(1, 2), 3));\n';
const base = (name, readme, extra = {}) => ({
  "package.json": JSON.stringify({ name, version: "1.0.0", type: "module", scripts: { test: "node --test" } }, null, 2),
  "index.js": "export const add = (a, b) => a + b;\n",
  "index.test.js": GOOD_TEST,
  "README.md": readme,
  ...extra,
});
const LICENSE = "MIT License\n\nPermission is hereby granted, free of charge, to any person obtaining a copy.\n";

export const REPOS = [
  {
    name: "alpha",
    required: "a licence",
    planted: ["key-in-history", "readme-command-fails", "dead-link", "no-licence"],
    commits: [
      base("alpha", "# Alpha\n", { "config.js": `export const token = "${FAKE_KEY}";\n` }),
      base("alpha", "# Alpha\n\nAdds numbers.\n\n```\nnpm install\nnpm run check\n```\n\nSee the [docs](https://www.iana.org/this-page-does-not-exist-404).\n", { "config.js": "export const token = process.env.TOKEN;\n", ".env.example": "TOKEN=\n" }),
    ],
  },
  {
    name: "beta",
    required: "a licence and a write-up",
    planted: ["env-tracked", "no-settings-example", "big-file", "test-fails", "missing-write-up"],
    commits: [
      base("beta", "# Beta\n\nAdds numbers. Needs `API_URL`.\n\n```\nnpm install\nnpm test\n```\n", { LICENSE, ".env": "API_URL=http://localhost:9\n", "settings.js": "export const url = process.env.API_URL;\n", "index.js": "export const add = (a, b) => a - b;\n", "video.bin": Buffer.alloc(6 * 1024 * 1024, 7) }),
    ],
  },
  {
    // Two things here look wrong and aren't: a placeholder key, and a link that only takes POST.
    name: "gamma",
    required: "a licence and a write-up",
    planted: [],
    commits: [
      base("gamma", "# Gamma\n\nAdds numbers. Set `TOKEN`, for example `sk-your-key-here`.\n\n```\nnpm install\nnpm test\n```\n\nAgents: https://merit-theta-six.vercel.app/mcp\n", { LICENSE, ".env.example": "TOKEN=sk-your-key-here\n", "WRITEUP.md": "What it does: adds numbers.\n" }),
    ],
  },
];

export function plant(folder) {
  for (const { name, commits } of REPOS) {
    const at = join(folder, name);
    rmSync(at, { recursive: true, force: true });
    mkdirSync(at, { recursive: true });
    const git = (...args) => execFileSync("git", ["-c", "user.name=Lift", "-c", "user.email=lift@example.com", "-c", "core.autocrlf=false", ...args], { cwd: at, stdio: "pipe" });
    git("init", "-q", "-b", "main");
    commits.forEach((files, n) => {
      for (const [file, text] of Object.entries(files)) writeFileSync(join(at, file), text);
      git("add", "-A");
      git("commit", "-q", "-m", n ? "Tidy up" : "First version");
    });
  }
}

if (process.argv[1]?.endsWith("plant.mjs")) {
  if (!process.argv[2]) throw new Error("Give an empty folder.");
  plant(process.argv[2]);
  console.log(REPOS.map((r) => `${r.name}: ${r.planted.join(", ") || "clean"}`).join("\n"));
}
