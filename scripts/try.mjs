// Saves what `merit.mjs try` really printed for the two sample programs, for the front page. Free services only.
// Usage: node --env-file=.env.local scripts/try.mjs
import { spawnSync } from "node:child_process";
import { writeFileSync } from "node:fs";
const all = {};
for (const [name, command] of [["JavaScript", ["node", "sample.mjs", "Nairobi", "49"]], ["Python", ["python", "sample.py", "Nairobi", "49"]]]) {
  const began = Date.now();
  const { stdout, status } = spawnSync("node", ["../merit.mjs", "try", "--yes", "--", ...command], { cwd: "public/kit", encoding: "utf8" });
  if (status !== 0) throw new Error(stdout);
  all[name] = { command: command.join(" "), exit: status, seconds: Math.round((Date.now() - began) / 1000), at: new Date().toISOString(), said: stdout.slice(stdout.indexOf("All is well"), stdout.indexOf("\nFor your README")).trim() };
}
writeFileSync("data/try.json", `${JSON.stringify(all, null, 1)}\n`);
console.log(all.JavaScript.seconds, all.Python.seconds, "seconds");
