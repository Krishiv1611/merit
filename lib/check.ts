/** Checks a list that is already filled in. A few rows the user is sure of teach and test the service; the others are compared. */
import { samePlaceName } from "./evidence";
import { Merit } from "./merit";
import type { Table } from "./table";
import type { Ports } from "./types";
import { matches } from "./value";

export type Difference = { r: number; c: number; name: string; yours: string; theirs: string; by: string };
export type Checked = { wrong: Difference[]; checked: number; why: string };

export async function checkList(table: Table, c: number, trusted: number[], ports: Ports, { signal, freeOnly }: { signal?: AbortSignal; freeOnly?: boolean } = {}): Promise<Checked> {
  const { from } = table.columns[c]!;
  const merit = new Merit({ ports, ...(signal && { signal }), ...(freeOnly && { freeOnly }) });
  const sure: Table = { columns: table.columns, rows: trusted.map((r) => table.rows[r]!) };
  const result = await merit.examineColumn(sure, c);
  if (!result.winner) return { wrong: [], checked: 0, why: result.trials.find((t) => t.verdict === "wrong" && t.marks.some((m) => !m.right && m.answer))?.why || result.why };
  const rows = table.rows.flatMap((row, r) => (!trusted.includes(r) && row[from]?.trim() && row[c]?.trim() ? [r] : []));
  const cells = await Promise.all(rows.map((r) => merit.fillCell(sure, c, table.rows[r]![from]!, result)));
  const answered = rows.flatMap((r, n) => (cells[n]!.value && cells[n]!.state !== "doubted" ? [{ r, cell: cells[n]! }] : []));
  const wrong = answered.flatMap(({ r, cell }) => {
    const yours = table.rows[r]![c]!.trim();
    return matches(cell.value, yours) || samePlaceName(cell.value, yours) ? [] : [{ r, c, name: table.rows[r]![0]!, yours, theirs: cell.value, by: cell.source!.name }];
  });
  return { wrong, checked: answered.length, why: "" };
}
