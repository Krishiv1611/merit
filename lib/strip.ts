/** What the screen says about each column's exam, and about a blank. */
import type { SheetState } from "./sheet";
import type { Cell, Trial } from "./types";

export type Chip = { name: string; right: number; of: number; verdict: Trial["verdict"]; job: "winner" | "backup" | null };
export type ColumnStrip = { column: string; c: number; busy: boolean; chips: Chip[] };

export function strip({ table, results, trials, stages }: SheetState): ColumnStrip[] {
  return table.columns.flatMap((column, c) => {
    if (!c) return [];
    const result = results[c];
    const jobOf = (t: Trial): Chip["job"] => (t.service === result?.winner?.ask.service ? "winner" : t.service === result?.backup?.ask.service ? "backup" : null);
    const place = (chip: Chip) => (chip.job === "winner" ? 0 : chip.job === "backup" ? 1 : 2);
    const chips = trials[c]!.map((t): Chip => ({ name: t.name, right: t.marks.filter((m) => m.right).length, of: t.marks.length, verdict: t.verdict, job: jobOf(t) }));
    return [{ column: column.name, c, busy: stages[c] !== null, chips: chips.sort((a, b) => place(a) - place(b)) }];
  });
}

const MOST = 80;
/** The first sentence of why a cell is blank. The rest is in its panel. */
export function reason({ why }: Cell): string {
  const first = why.split(/(?<=[.!?])\s/)[0]!;
  return first.length > MOST ? `${first.slice(0, MOST - 1).trimEnd()}…` : first;
}
