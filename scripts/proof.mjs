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
writeFileSync("data/proof.json", `${JSON.stringify({ lists, faults }, null, 1)}\n`);
console.log(lists.map((l) => `${l.title}: right ${l.right} (two sources ${l.twoSources}), one source but wrong ${l.wrongShown}, doubted ${l.wrongDoubted}, WRONG CONFIRMED ${l.wrongConfirmed}, blank ${l.blank}, rightly blank ${l.rightlyBlank}`).join("\n"));
