// Collects the exam results into the page at /proof. Run after an exam: node scripts/proof.mjs
import { existsSync, readFileSync, writeFileSync } from "node:fs";
const read = (id) => (existsSync(`exam/result-${id}.json`) ? JSON.parse(readFileSync(`exam/result-${id}.json`, "utf8")) : null);
const row = (id, title, blind) => {
  const run = read(id);
  if (!run) return null;
  const n = (...marks) => run.cells.filter((c) => marks.includes(c.mark)).length;
  return {
    title, blind, file: `exam/result-${id}.json`,
    right: n("right", "oneSourceRight", "doubtedRight"), twoSources: n("right"), wrongShown: n("oneSourceWrong"), wrongDoubted: n("doubtedWrong"), wrongConfirmed: n("wrong"), blank: n("blank"), rightlyBlank: n("rightlyBlank"),
    alone: run.alone,
    misses: run.cells.filter((c) => ["wrong", "oneSourceWrong", "doubtedWrong", "blank"].includes(c.mark)).map((c) => ({ row: c.row, column: c.column, value: c.value, want: [c.want].flat().filter(Boolean).join(" or "), said: { wrong: "Two sources", oneSourceWrong: "One source", doubtedWrong: "In doubt", blank: "Not found" }[c.mark], why: c.why })),
  };
};
const lists = [
  row("blind-companies-first", "Companies: headquarters", true),
  row("blind-cities-first", "Cities: time zone", true),
  row("blind-codes-first", "Currency codes: name", true),
  row("companies-free", "Companies: website, headquarters, country, founded", false),
].filter(Boolean);
const faults = JSON.parse(process.argv[2] ?? '{"broken":192,"confirmed":264,"wrongConfirmed":0}');
// The workflow test: every run is listed, whatever it shows. The full answers stay in the results file.
const LIFT = "workflows/lift/results.json";
const median = (all) => { const s = all.filter((n) => n !== null).sort((a, b) => a - b); return s.length ? (s[Math.floor((s.length - 1) / 2)] + s[Math.ceil((s.length - 1) / 2)]) / 2 : null; };
const tested = existsSync(LIFT) ? JSON.parse(readFileSync(LIFT, "utf8")) : null;
const hand = tested && JSON.parse(readFileSync("workflows/lift/by-hand.json", "utf8")).runs;
const byHand = (r) => hand.find((h) => h.repo === r.repo && h.arm === r.arm && h.round === r.round).found;
const side = (arm) => { const runs = tested.runs.filter((r) => r.arm === arm); return { runs: runs.length, passed: runs.filter((r) => r.pass).length, found: runs.reduce((n, r) => n + r.found, 0), foundByHand: runs.reduce((n, r) => n + byHand(r), 0), planted: runs.reduce((n, r) => n + r.planted, 0), falseAlarms: runs.reduce((n, r) => n + r.falseAlarms.length, 0), turns: median(runs.map((r) => r.turns)), seconds: median(runs.map((r) => r.seconds)) }; };
const lift = tested && { file: LIFT, model: tested.model, date: tested.date, cold: side("cold"), workflow: side("workflow"), runs: tested.runs.map((r) => ({ arm: r.arm, round: r.round, repo: r.repo, pass: r.pass, found: r.found, foundByHand: byHand(r), planted: r.planted, falseAlarms: r.falseAlarms.length, turns: r.turns, seconds: r.seconds })) };
writeFileSync("data/proof.json", `${JSON.stringify({ lists, faults, lift }, null, 1)}\n`);
if (lift) console.log(JSON.stringify({ cold: lift.cold, workflow: lift.workflow }));
console.log(lists.map((l) => `${l.title}: right ${l.right} (two sources ${l.twoSources}), one source but wrong ${l.wrongShown}, doubted ${l.wrongDoubted}, WRONG CONFIRMED ${l.wrongConfirmed}, blank ${l.blank}, rightly blank ${l.rightlyBlank}`).join("\n"));
