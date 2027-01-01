// See README.md for the rules. Costs about six credits a question.
import { spawn } from "node:child_process";
import { writeFileSync } from "node:fs";

const ROUND = process.argv[2] ?? "1", QUESTIONS = ROUND === "3" ? [["Which river flows through Cairo?", "Nile"], ["Who painted The Starry Night?", "Gogh"], ["Which country is the largest in South America?", "Brazil"], ["Which animal is the fastest on land?", "cheetah"], ["Which city is the capital of Canada?", "Ottawa"]] : ROUND === "2" ? [["Which desert is the largest in Africa?", "Sahara"], ["Who wrote Pride and Prejudice?", "Austen"], ["Which metal is the lightest?", "lithium"]] : [["Who painted the Mona Lisa?", "Leonardo"], ["Which planet is the largest in the solar system?", "Jupiter"], ["Which ocean is the deepest?", "Pacific"], ["Which mountain is the highest in Africa?", "Kilimanjaro", "seen before"]], tries = [];
for (const [question, expected, seen] of QUESTIONS) {
  const began = Date.now(), child = spawn(process.execPath, ["public/merit.mjs", "try", "--paid", "--yes", "--expect", expected, "--", process.execPath, "public/kit/ask.mjs", question]);
  let out = "";
  child.stdout.on("data", (d) => (out += d)); child.stderr.on("data", (d) => (out += d)); child.stdin.end();
  const exit = await new Promise((done) => child.on("close", done)), said = /All is well[\s\S]*?went on\.[^\n]*/.exec(out)?.[0] ?? out.slice(-1500);
  tries.push({ question, expected, ...(seen && { seen: true }), exit, seconds: Math.round((Date.now() - began) / 1000), said });
  console.log(`== ${question}\n${said}\n`);
  writeFileSync(`workflows/ask/results${ROUND === "1" ? "" : `-${ROUND}`}.json`, `${JSON.stringify({ at: new Date().toISOString(), tries }, null, 1)}\n`);
}
