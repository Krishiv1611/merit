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
// The stand-ins: how often each pair agreed, and every time it didn't.
const asked = JSON.parse(readFileSync("data/pairs-results.json", "utf8"));
const said = (side) => (side.value ? [side.value.city ?? side.value.rate, side.value.code].filter(Boolean).join(", ") : "no answer");
const standIns = Object.entries(asked).filter(([name]) => name !== "search").map(([name, r]) => ({
  title: { rate: "Exchange rates", place: "Country of a city", "place, first round": "Country of a city, first round"}[name] ?? name,
  sides: r.sides, agreed: r.agreed, tried: r.tried, passed: r.agreed / r.tried >= 0.9,
  misses: r.runs.filter((x) => x.agree === false).map((x) => ({ input: typeof x.input === "string" ? x.input : `${x.input.from} to ${x.input.to}`, a: said(x.a), b: said(x.b) })),
}));
// Search and pages: three services, each scored for itself.
const { search, page, pageAgain } = JSON.parse(readFileSync("data/cast.json", "utf8"));
const cast = [["Web search", search, 14, ["Tavily", "Firecrawl"]], ["Reading a web page, first round", page, 11, []], ["Reading a web page, second round", pageAgain, 9, ["Tavily", "Firecrawl"]]].flatMap(([job, rows, needed, offered]) => ["Exa", "Tavily", "Firecrawl"].filter((name) => rows[0][name]).map((name) => ({ job, name, right: rows.filter((r) => r[name].right).length, of: rows.length, needed, offered: offered.includes(name), misses: rows.filter((r) => !r[name].right).map((r) => `${r.input.replace(/^https?:\/\/(www\.)?/, "")}${r[name].failed ? " (no answer in 25 s)" : ""}`) })));
const askFirst = JSON.parse(readFileSync("data/ask-first.json", "utf8"));
const askSecond = JSON.parse(readFileSync("data/ask-second.json", "utf8"));
const { JavaScript, Python } = JSON.parse(readFileSync("data/try.json", "utf8"));
// The backup workflow: all twelve runs.
const BACKUP = "workflows/backup/results.json";
const made = existsSync(BACKUP) ? JSON.parse(readFileSync(BACKUP, "utf8")) : null;
const half = (arm) => { const runs = made.runs.filter((r) => r.arm === arm); return { runs: runs.length, passed: runs.reduce((n, r) => n + (r.passed ?? 0), 0), of: runs.reduce((n, r) => n + (r.of ?? 0), 0), turns: median(runs.map((r) => r.turns)), seconds: median(runs.map((r) => r.seconds)) }; };
const good = (row) => /^right(,(?! but)| to)/.test(row);
const backup = made && { file: BACKUP, model: made.model, date: made.date, cold: half("cold"), workflow: half("workflow"), runs: made.runs.map((r) => ({ app: r.app, arm: r.arm, round: r.round, turns: r.turns, seconds: r.seconds, lines: r.program.trim().split("\n").length, passed: r.passed, of: r.of, misses: Object.entries(r.rows ?? {}).filter(([, v]) => !good(v)).map(([k, v]) => `${k}: ${v}`) })) };
const { runs: plain } = JSON.parse(readFileSync("exam/result-plain-agent.json", "utf8"));
writeFileSync("data/proof.json", `${JSON.stringify({ standIns, cast, tries: { JavaScript, Python }, askFirst, askSecond, backup, plain: plain.map(({ answers: _, ...r }) => r), lists, faults, lift }, null, 1)}\n`);
if (backup) console.log(JSON.stringify({ cold: backup.cold, workflow: backup.workflow }));
if (lift) console.log(JSON.stringify({ cold: lift.cold, workflow: lift.workflow }));
console.log(lists.map((l) => `${l.title}: right ${l.right} (two sources ${l.twoSources}), one source but wrong ${l.wrongShown}, doubted ${l.wrongDoubted}, WRONG CONFIRMED ${l.wrongConfirmed}, blank ${l.blank}, rightly blank ${l.rightlyBlank}`).join("\n"));
