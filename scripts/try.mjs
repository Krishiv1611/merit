// Saves what `merit.mjs try` and `merit.mjs rehearse --check` really printed for the sample programs, for the site. Free services only.
// Usage: node --env-file=.env.local scripts/try.mjs [all]      With `all`: only the long one, every way of failing.
import { spawn } from "node:child_process";
import { writeFileSync } from "node:fs";
const run = (options, command, from, to) => new Promise((done, fail) => {
  const began = Date.now(), child = spawn("node", ["../merit.mjs", ...options, "--yes", "--", ...command], { cwd: "public/kit" });
  let out = "";
  child.stdout.setEncoding("utf8").on("data", (d) => (out += d));
  child.on("close", (exit) => {
    const start = out.indexOf(from), end = out.indexOf(to);
    if (exit !== 0 || start < 0 || end < 0) return fail(new Error(out));
    done({ command: command.join(" "), exit, seconds: Math.round((Date.now() - began) / 1000), at: new Date().toISOString(), said: out.slice(start, end).trim() });
  });
});
const TRY = ["All is well", "\nFor your README"];
if (process.argv[2] === "all") {
  const all = await run(["try", "--all"], ["node", "sample.mjs", "Nairobi", "49"], ...TRY);
  writeFileSync("data/try-all.json", `${JSON.stringify(all, null, 1)}\n`);
  console.log(all.said.split("\n").pop(), all.seconds, "seconds");
  process.exit();
}
const [JavaScript, Python, rehearsal] = await Promise.all([
  run(["try"], ["node", "sample.mjs", "Nairobi", "49"], ...TRY),
  run(["try"], ["python", "sample.py", "Nairobi", "49"], ...TRY),
  run(["rehearse", "--check"], ["node", "ticket.mjs"], "When all is well", "\nTo keep it on"),
]);
for (const [file, value] of [["try", { JavaScript, Python }], ["rehearsal", rehearsal]]) writeFileSync(`data/${file}.json`, `${JSON.stringify(value, null, 1)}\n`);
console.log(JavaScript.seconds, Python.seconds, rehearsal.seconds, "seconds");
