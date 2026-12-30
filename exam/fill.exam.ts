import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { it } from "vitest";
import { describeRule } from "@/lib/learn";
import { Merit, settleRow } from "@/lib/merit";
import type { Table } from "@/lib/table";
import type { Cell } from "@/lib/types";
import { matches } from "@/lib/value";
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
    const merit = new Merit({ ports, log: (l) => { if (!l.ok) console.log("   log:", l.service ?? "", l.what.slice(0, 80), "-", l.note); } });
    const table: Table = { columns: list.columns, also: list.also, rows: [...list.known, ...list.hidden.map((r) => [String(r[0]), ...list.columns.slice(1).map(() => "")])] };
    const known: Table = structuredClone(table);
    const cells: (Cell | null)[][] = list.hidden.map(() => list.columns.map(() => null));
    for (let col = 1; col < list.columns.length; col++) {
      const { name, from } = list.columns[col]!;
      const result = await merit.examineColumn(known, col);
      const by = (p: typeof result.winner) => (p ? `${p.ask.name} (${p.rules.map(describeRule).join(", or ")})` : "none");
      console.log(`\n## ${name}: ${by(result.winner)}, backup ${by(result.backup)} ${result.why}`);
      for (const t of result.trials) console.log(`   ${t.verdict.padEnd(11)} ${t.name}: ${t.why}`);
      for (const [n, row] of cells.entries()) {
        const r = list.known.length + n;
        row[col] = await merit.fillCell(known, col, table.rows[r]![from]!, result, from ? { subject: table.rows[r]![0], origin: row[from]?.source } : {});
        table.rows[r]![col] = row[col]!.value;
      }
    }
    const score = { right: 0, flaggedRight: 0, flaggedWrong: 0, blank: 0, wrong: 0 };
    const report: unknown[] = [];
    console.log("");
    for (const [n, row] of cells.entries()) {
      for (const [col, cell] of settleRow(row, list.columns.map((c) => c.name)).entries()) {
        if (!cell) continue;
        const want = [list.hidden[n]![col]!].flat();
        const right = want.some((w) => matches(cell.value, w));
        const mark = !cell.value ? "blank" : cell.state === "confirmed" ? (right ? "right" : "wrong") : right ? "flaggedRight" : "flaggedWrong";
        score[mark]++;
        report.push({ row: list.hidden[n]![0], column: list.columns[col]!.name, value: cell.value, want, mark, by: cell.source?.name ?? null, checkedBy: cell.check?.name ?? null, why: cell.why });
        console.log(`   ${mark.padEnd(13)} ${list.hidden[n]![0]}, ${list.columns[col]!.name}: ${cell.value || "-"} | ${cell.why}`);
      }
    }
    console.log("\nSCORE", list.id, JSON.stringify(score), "calls", JSON.stringify(counts));
    writeFileSync(here(`./result-${list.id}.json`), `${JSON.stringify({ list: list.id, note: list.note, score, cells: report }, null, 1)}\n`);
  });
}
