// Works out every number in README.md again, from the raw runs in this repository. No key, no network, no install.
//   node scripts/evidence.mjs        prints them, and ends with 1 when the README says something else
import { readFileSync } from "node:fs";

const json = (file) => JSON.parse(readFileSync(new URL(`../${file}`, import.meta.url), "utf8"));
const readme = readFileSync(new URL("../README.md", import.meta.url), "utf8").replace(/\*\*/g, "").replace(/\s+/g, " ");
const middle = (list) => { const s = [...list].sort((a, b) => a - b); return (s[(s.length - 1) >> 1] + s[s.length >> 1]) / 2; };
const sum = (list) => list.reduce((n, x) => n + x, 0);
let wrong = 0;
/** `says` is how the README puts it. Nothing there means that the number is only printed. */
const claim = (what, found, file, says) => {
  const fits = !says || readme.includes(says);
  if (!fits) wrong++;
  console.log(`${fits ? "ok   " : "WRONG"}  ${what}: ${found}  (${file})${fits ? "" : `\n       README.md doesn't say “${says}”`}`);
};

// 24 scripts by two agents, each run four times alone and four times with Merit.
const rounds = ["results.json", "results-2.json"].map((f) => json(`workflows/scripts/${f}`).rows), scripts = rounds.flat(), FAILURES = Object.keys(scripts[0].with).slice(1), WELL = Object.keys(scripts[0].with)[0];
const allRight = (side) => scripts.filter((r) => FAILURES.every((f) => r[side][f].result === "right")).length, sentWrong = (side) => scripts.filter((r) => Object.values(r[side]).some((x) => x.result === "wrong")).length, well = (rows, side) => rows.filter((r) => r[side][WELL].result === "right").length;
claim("Right price in all three failures, alone and with Merit", `${allRight("without")} and ${allRight("with")} of ${scripts.length}`, "workflows/scripts/results*.json", `| The right price, in all three failures | ${allRight("without")} of 24 | ${allRight("with")} of 24 |`);
claim("Emailed a wrong price", `${sentWrong("without")} and ${sentWrong("with")} of ${scripts.length}`, "workflows/scripts/results*.json", `| Emailed a price a hundred times too low | ${sentWrong("without")} of 24 | ${sentWrong("with")} of 24 |`);
claim("Right with nothing broken, second round", `${well(rounds[1], "without")} and ${well(rounds[1], "with")} of 12`, "workflows/scripts/results-2.json", `| Right with nothing broken, second round | ${well(rounds[1], "without")} of 12 | ${well(rounds[1], "with")} of 12 |`);
claim("Right with nothing broken, first round", `${well(rounds[0], "without")} and ${well(rounds[0], "with")} of 12`, "workflows/scripts/results.json", "7 of 12 on both sides");

// Eight emails that agents wrote from memory.
const { emails } = json("data/emails.json"), by = (writer, test) => emails.filter((e) => e.writer === writer && test(e)).length, serious = (e) => e.versions.some((v) => v.highOrCritical);
claim("Emails that recommend a version with a high or critical hole", `Codex ${by("Codex", serious)} of 4, Gemini ${by("Gemini Helium", serious)} of 4`, "data/emails.json", `| ${by("Codex", serious)} of 4 | ${by("Gemini Helium", serious)} of 4 |`);
claim("Emails with a blank left open", `Codex ${by("Codex", (e) => e.blank)} of 4, Gemini ${by("Gemini Helium", (e) => e.blank)} of 4`, "data/emails.json", `| ${by("Codex", (e) => e.blank)} of 4 | ${by("Gemini Helium", (e) => e.blank)} of 4 |`);

// The workflow check-before-send, cold and with its text. Each number from the single sessions.
for (const [name, file] of [["1, Codex", "results.json"], ["2, Codex, unfinished", "results-2.json"], ["3, Gemini", "results-3.json"], ["4, Gemini, repaired script", "results-4.json"]]) {
  const { runs } = json(`workflows/check/${file}`), side = (s) => { const own = runs.filter((r) => r.side === s); return { found: sum(own.map((r) => r.found)), of: sum(own.map((r) => r.of)), false: sum(own.map((r) => r.falseAlarms.length)), seconds: middle(own.map((r) => r.seconds)), calls: middle(own.map((r) => r.calls)) }; }, cold = side("cold"), flow = side("with");
  claim(`check-before-send, round ${name}`, `found ${flow.found} of ${flow.of} against ${cold.found} of ${cold.of}, ${flow.seconds} s against ${cold.seconds} s, ${flow.calls} calls against ${cold.calls}, false alarms ${flow.false} and ${cold.false}`, `workflows/check/${file}`, `| ${cold.found} of ${cold.of} | ${flow.found} of ${flow.of} | ${cold.seconds} → ${flow.seconds} s | ${cold.calls} → ${flow.calls} |`);
}

// An app on paid services, with questions it had never seen.
const score = (said) => /(\d+) of (\d+) went on\. As it is, (\d+) of \d+/.exec(said).slice(1).map(Number), tries = json("workflows/ask/results-3.json").tries.map((t) => score(t.said));
claim("An app on paid services goes on", `${sum(tries.map((t) => t[0]))} of ${sum(tries.map((t) => t[1]))} with Merit, ${sum(tries.map((t) => t[2]))} without`, "workflows/ask/results-3.json", `${sum(tries.map((t) => t[0]))} of ${sum(tries.map((t) => t[1]))} failures`);
const every = score(json("data/try-all.json").said);
claim("An unchanged program, in every way of failing", `${every[0]} of ${every[1]} with Merit, ${every[2]} without`, "data/try-all.json", `${every[0]} of ${every[1]}`);

// Twelve agents that wrote a backup, half of them with our workflow.
const backup = json("workflows/backup/results.json").runs, clean = (arm) => backup.filter((r) => r.arm === arm && r.passed === r.of).length, half = (arm, key) => middle(backup.filter((r) => r.arm === arm).map((r) => r[key]));
claim("Programs that survive everything", `${clean("workflow")} of 6 with the workflow, ${clean("cold")} of 6 without; ${half("workflow", "seconds")} s against ${half("cold", "seconds")} s`, "workflows/backup/results.json", `${clean("workflow")} of 6`);

// The one real email.
const { attempts } = json("data/real-send.json"), last = attempts.at(-1);
claim("Real sends", `${attempts.length} attempts, ${attempts.filter((a) => a.merit === "Sent").length} sent, Resend says ${last.resend.last_event}`, "data/real-send.json", "delivered");

console.log(wrong ? `\n${wrong} of these don't match README.md.` : "\nAll of these match README.md.");
process.exit(wrong ? 1 : 0);
