import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";
import { describeRule, read } from "@/lib/learn";
import { Merit, settleRow } from "@/lib/merit";
import { checkTable, type Table } from "@/lib/table";
import type { Cell } from "@/lib/types";
import { kindOf, matches, tidy } from "@/lib/value";
import { LISTS } from "./lists";
import { recordOpening } from "./opening";
import { savedPorts } from "./ports";

const here = (f: string) => fileURLToPath(new URL(f, import.meta.url));
if (process.env.LIVE === "1") for (const line of readFileSync(here("../.env.local"), "utf8").split("\n")) { const m = /^(\w+)=(.*)$/.exec(line.trim()); if (m) process.env[m[1]!] ??= m[2]; }

const only = process.env.LIST;
if (process.env.OPENING) it("records the opening table", () => recordOpening(savedPorts(here("./replies-opening.json")), here("../data/opening.json")));
else for (const list of LISTS.filter((l) => !only || l.id === only)) {
  it(`fills ${list.id}`, async () => {
    const { ports, counts } = savedPorts(here(`./replies-${list.id}.json`));
    const merit = new Merit({ ports, freeOnly: process.env.FREE === "1", log: (l) => { if (!l.ok) console.log("   log:", l.service ?? "", l.what.slice(0, 80), "-", l.note); } });
    const table: Table = { columns: list.columns, also: list.also, rows: [...list.known, ...list.hidden.map((r) => [String(r[0]), ...list.columns.slice(1).map(() => "")])] };
    // The product takes no bigger list than this, so neither does the exam.
    expect(checkTable({ columns: table.columns, rows: table.rows })).toBeTypeOf("object");
    const known: Table = structuredClone(table);
    const cells: (Cell | null)[][] = list.hidden.map(() => list.columns.map(() => null));
    /** What the same service would have put there on its own: no check that its pages name the thing, and no second source. */
    const alone: string[][] = list.hidden.map(() => []);
    for (let col = 1; col < list.columns.length; col++) {
      const { name, from } = list.columns[col]!;
      const result = await merit.examineColumn(known, col);
      const by = (p: typeof result.winner) => (p ? `${p.ask.name} (${p.rules.map(describeRule).join(", or ")})` : "none");
      console.log(`\n## ${name}: ${by(result.winner)}, backup ${by(result.backup)} ${result.why}`);
      for (const t of result.trials) console.log(`   ${t.verdict.padEnd(11)} ${t.name}: ${t.why}`);
      for (const [n, row] of cells.entries()) {
        const r = list.known.length + n;
        row[col] = await merit.fillCell(known, col, table.rows[r]![from]!, result, from && row[from] ? { origin: row[from]!.source, parent: { state: row[from]!.state, name: list.columns[from]!.name } } : {});
        const input = table.rows[r]![from]!;
        const reply = result.winner && input ? await ports.ask(result.winner.ask, input).catch(() => null) : null;
        const found = reply?.ok ? read(result.winner!.rules, reply.body, input) : null;
        alone[n]![col] = (found && tidy(found.value, kindOf(list.known[0]![col]!))) ?? "";
        table.rows[r]![col] = row[col]!.value;
      }
    }
    const score = { right: 0, oneSourceRight: 0, oneSourceWrong: 0, doubtedRight: 0, doubtedWrong: 0, blank: 0, rightlyBlank: 0, wrong: 0 };
    const byItself = { right: 0, wrong: 0, blank: 0 };
    const report: unknown[] = [];
    console.log("");
    for (const [n, row] of cells.entries()) {
      for (const [col, cell] of settleRow(row, list.columns.map((c) => c.name)).entries()) {
        if (!cell) continue;
        const want = [list.hidden[n]![col]!].flat();
        const right = want.some((w) => w !== "" && matches(cell.value, w));
        const lone = alone[n]![col]!;
        byItself[!lone ? "blank" : want.some((w) => w !== "" && matches(lone, w)) ? "right" : "wrong"]++;
        const mark = !cell.value ? (want.includes("") ? "rightlyBlank" : "blank") : cell.state === "confirmed" ? (right ? "right" : "wrong") : cell.state === "single" ? (right ? "oneSourceRight" : "oneSourceWrong") : right ? "doubtedRight" : "doubtedWrong";
        score[mark]++;
        report.push({ row: list.hidden[n]![0], column: list.columns[col]!.name, value: cell.value, want, mark, alone: lone, by: cell.source?.name ?? null, checkedBy: cell.check?.name ?? null, why: cell.why });
        console.log(`   ${mark.padEnd(13)} ${list.hidden[n]![0]}, ${list.columns[col]!.name}: ${cell.value || "-"} | ${cell.why}`);
      }
    }
    console.log("\nSCORE", list.id, JSON.stringify(score), "calls", JSON.stringify(counts));
    console.log("ALONE", list.id, JSON.stringify(byItself));
    // The first run of a blind list is the only blind one, so nothing overwrites it.
    const first = here(`./result-${list.id}-first.json`);
    const file = list.id.startsWith("blind") && !existsSync(first) ? first : here(`./result-${list.id}.json`);
    writeFileSync(file, `${JSON.stringify({ list: list.id, note: list.note, score, alone: byItself, cells: report }, null, 1)}\n`);
    if (list.gate) {
      const cells = report as { mark: string }[];
      expect(cells.filter((c) => c.mark === "wrong"), "confirmed but wrong").toEqual([]);
      expect(score.right + score.oneSourceRight + score.doubtedRight, "right cells").toBeGreaterThanOrEqual(list.gate.right);
      expect(score.rightlyBlank, "right blanks").toBe(list.gate.blank);
      expect(counts.paid, "paid calls").toBe(0);
    }
  });
}
