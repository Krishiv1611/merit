/** Fills a whole table in one go, for an agent that waits for a single reply. What isn't done in time is named, not lost. */
import { Merit, settleRow } from "./merit";
import type { Table } from "./table";
import type { Cell, ColumnResult, Ports } from "./types";

export type Filled = {
  cells: (Cell | null)[][];
  results: (ColumnResult | null)[];
  unfinished: { row: string; column: string }[];
  /** What stopped the unfinished ones, if it wasn't time. */
  problem: string | null;
};

export async function fillTable(table: Table, ports: Ports, { deadlineMs = 50_000, retryWaitMs, freeOnly }: { deadlineMs?: number; retryWaitMs?: number; freeOnly?: boolean } = {}): Promise<Filled> {
  const stop = new AbortController();
  const merit = new Merit({ ports, signal: stop.signal, ...(freeOnly && { freeOnly }), ...(retryWaitMs !== undefined && { retryWaitMs }) });
  const cells: (Cell | null)[][] = table.rows.map((row) => row.map(() => null));
  const results: (ColumnResult | null)[] = table.columns.map(() => null);
  let problem: string | null = null;
  const failed = (error: unknown) => { if (!stop.signal.aborted) problem ??= error instanceof Error ? error.message : "Something went wrong."; };

  const wanted = table.rows.map((row) => (row[0]?.trim() ? table.columns.flatMap((_, c) => (c && !row[c]?.trim() ? [c] : [])) : []));
  const exams = new Map([...new Set(wanted.flat())].map((c) => [c, merit.examineColumn(table, c).then((result) => { if (!stop.signal.aborted) results[c] = result; return result; })]));
  // A failure is reported by the cells that wait for it.
  for (const exam of exams.values()) exam.catch(() => {});
  const work = Promise.all(
    table.rows.map(async (row, r) => {
      const jobs = new Map<number, Promise<Cell | null>>();
      for (const c of wanted[r]!) {
        const { from } = table.columns[c]!;
        const job = (async () => {
          const upstream = from && jobs.has(from) ? await jobs.get(from) : undefined;
          const result = await exams.get(c)!;
          // The cell this one is looked up from wasn't reached, so this one isn't either.
          if (upstream === null) return null;
          const input = row[from]?.trim() || upstream?.value || "";
          const cell: Cell = result.winner
            ? await merit.fillCell(table, c, input, result, upstream ? { origin: upstream.source, parent: { state: upstream.state, name: table.columns[from]!.name } } : {})
            : { value: "", state: "blank", why: result.why, source: null, check: null };
          if (stop.signal.aborted) return null;
          return (cells[r]![c] = cell);
        })();
        jobs.set(c, job.catch((error) => { failed(error); return null; }));
      }
      await Promise.all(jobs.values());
    }),
  );
  let timer: ReturnType<typeof setTimeout>;
  // Whoever is still working is left behind: a service that never answers can't hold up the rest.
  await Promise.race([work, new Promise<void>((done) => { timer = setTimeout(done, deadlineMs); })]);
  clearTimeout(timer!);
  stop.abort();

  const names = table.columns.map((c) => c.name);
  return {
    cells: cells.map((row) => settleRow([...row], names) as (Cell | null)[]),
    results: [...results],
    unfinished: wanted.flatMap((cs, r) => cs.filter((c) => !cells[r]![c]).map((c) => ({ row: table.rows[r]![0]!, column: names[c]! }))),
    problem,
  };
}
