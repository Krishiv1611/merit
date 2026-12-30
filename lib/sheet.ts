/**
 * The list on screen: what the user typed, what Merit filled in, and the work
 * in between. No React here, so it can be tested with stand-in services.
 */
import { Merit, settleRow } from "./merit";
import { checkList, type Checked } from "./check";
import { KNOWN_NEEDED, knownRows, LIMITS, type Table } from "./table";
import { Stopped } from "./stopped";
import type { Cell, ColumnResult, LogLine, Ports, Trial } from "./types";

export type Opening = { recordedAt: string; table: Table; results: (ColumnResult | null)[]; cells: (Cell | null)[][] };
export type Stage = "finding" | "testing" | null;
export type SheetState = {
  table: Table;
  cells: (Cell | null)[][];
  results: (ColumnResult | null)[];
  /** Exams as they come in, before a column has its result. */
  trials: Trial[][];
  stages: Stage[];
  waiting: Set<string>;
  without: string[][];
  suggested: Record<string, string>;
  log: LogLine[];
  error: string | null;
  running: boolean;
  recordedAt: string | null;
  /** What a check of a full list found. */
  found: Checked | null;
};
export const at = (r: number, c: number) => `${r}:${c}`;

export { Stopped };

const empty = (table: Table): SheetState => ({
  table,
  cells: table.rows.map((row) => row.map(() => null)),
  results: table.columns.map(() => null),
  trials: table.columns.map(() => []),
  stages: table.columns.map(() => null),
  waiting: new Set(),
  without: table.columns.map(() => []),
  suggested: {},
  log: [],
  error: null,
  running: false,
  recordedAt: null,
  found: null,
});

export class Sheet {
  state: SheetState;
  #ports: Ports;
  #merit!: Merit;
  #stop = new AbortController();
  #listeners = new Set<() => void>();
  /** What each column's result was based on. A change means the exam must be taken again. */
  #basis: string[] = [];
  /** Services that cost credits are asked only on the visitor's own key. */
  #freeOnly = true;
  /** Backups still being tested while cells already fill. */
  #backups: Promise<void>[] = [];

  constructor(ports: Ports, opening?: Opening) {
    this.#ports = ports;
    this.state = empty({ columns: [{ name: "", from: 0 }, { name: "", from: 0 }], rows: [["", ""]] });
    this.#renew();
    if (opening) {
      this.state = { ...empty(opening.table), cells: opening.cells, results: opening.results, trials: opening.results.map((r) => r?.trials ?? []), recordedAt: opening.recordedAt };
      this.#basis = opening.table.columns.map((_, c) => this.#basisOf(c));
    }
  }

  subscribe = (listener: () => void) => {
    this.#listeners.add(listener);
    return () => void this.#listeners.delete(listener);
  };
  snapshot = () => this.state;

  #set(patch: Partial<SheetState>) {
    this.state = { ...this.state, ...patch };
    for (const listener of this.#listeners) listener();
  }
  #renew() {
    this.#stop.abort();
    this.#stop = new AbortController();
    const { signal } = this.#stop;
    this.#merit = new Merit({ ports: this.#ports, signal, freeOnly: this.#freeOnly, log: (line) => !signal.aborted && this.#set({ log: [...this.state.log, line].slice(-400) }) });
  }

  /** What a cell shows: the user's own answer, or the one Merit found. */
  value(r: number, c: number): string {
    return this.state.table.rows[r]?.[c]?.trim() || this.state.cells[r]?.[c]?.value || "";
  }
  values(): string[][] {
    return [this.state.table.columns.map((c) => c.name), ...this.state.table.rows.map((row, r) => row.map((_, c) => this.value(r, c))).filter((row) => row.some(Boolean))];
  }

  usePaid(on: boolean) {
    if (this.#freeOnly !== on) return;
    this.#freeOnly = !on;
    this.stop();
  }

  load(table: Table) {
    this.#renew();
    this.#basis = [];
    this.#set(empty(table));
  }
  stop() {
    this.#renew();
    this.#set({ running: false, waiting: new Set(), stages: this.state.stages.map(() => null) });
  }
  dismiss() {
    this.#set({ error: null });
  }

  type(r: number, c: number, text: string) {
    const rows = this.state.table.rows.map((row, i) => (i === r ? row.map((v, j) => (j === c ? text.slice(0, LIMITS.cell) : v)) : row));
    // Anything looked up from this cell no longer fits it.
    const stale = new Set([c]);
    for (const [j, column] of this.state.table.columns.entries()) if (j && stale.has(column.from)) stale.add(j);
    const cells = this.state.cells.map((row, i) => (i === r ? row.map((cell, j) => (stale.has(j) ? null : cell)) : row));
    const { [at(r, c)]: _, ...suggested } = this.state.suggested;
    this.#set({ table: { ...this.state.table, rows }, cells, suggested, found: null });
  }
  addRow(first = "") {
    if (this.state.table.rows.length >= LIMITS.rows) return this.#set({ error: `A list can have up to ${LIMITS.rows} rows.` });
    const width = this.state.table.columns.length;
    this.#set({
      table: { ...this.state.table, rows: [...this.state.table.rows, Array.from({ length: width }, (_, i) => (i ? "" : first.trim().slice(0, LIMITS.cell)))] },
      cells: [...this.state.cells, Array.from({ length: width }, () => null)],
    });
  }
  removeRow(r: number) {
    this.stop();
    const shift = (record: Record<string, unknown>) =>
      Object.fromEntries(Object.entries(record).flatMap(([k, v]) => { const [i, c] = k.split(":").map(Number) as [number, number]; return i === r ? [] : [[at(i > r ? i - 1 : i, c), v]]; }));
    this.#set({
      table: { ...this.state.table, rows: this.state.table.rows.filter((_, i) => i !== r), also: shift(this.state.table.also ?? {}) as Record<string, string[]> },
      cells: this.state.cells.filter((_, i) => i !== r),
      suggested: shift(this.state.suggested) as Record<string, string>,
    });
  }
  setColumn(c: number, change: { name?: string; from?: number }) {
    const columns = this.state.table.columns.map((column, i) => (i === c ? { ...column, ...change } : column));
    this.#clearFrom(c, { table: { ...this.state.table, columns } });
  }

  suggest(answers: Record<string, string>) {
    this.#set({ suggested: answers });
  }
  /** Turns a suggestion, or a found answer, into the user's own. Only then does it count as known. */
  keep(r: number, c: number, text: string) {
    this.type(r, c, text);
  }

  /** The user says a service's answer is another name for theirs. */
  accept(c: number, input: string, answer: string) {
    const { table } = this.state;
    const r = table.rows.findIndex((row) => row[table.columns[c]!.from]?.trim() === input);
    if (r < 0) return;
    const also = { ...table.also, [at(r, c)]: [...(table.also?.[at(r, c)] ?? []), answer] };
    this.#clearFrom(c, { table: { ...table, also } });
    void this.run();
  }
  /** Removes a service from a column. Its answers go, and the column is filled again from whoever else passes. */
  takeOut(c: number) {
    const service = this.state.results[c]?.winner?.ask.service;
    if (!service) return;
    this.#clearFrom(c, { without: this.state.without.map((list, i) => (i === c ? [...list, service] : list)) });
    void this.run();
  }
  bringBack(c: number) {
    this.#clearFrom(c, { without: this.state.without.map((list, i) => (i === c ? [] : list)) });
    void this.run();
  }

  /** Asks the winner about something it hasn't seen. Nothing is searched for again, and the list stays as it is. */
  async tryOne(c: number, input: string, first?: (cell: Cell) => void): Promise<Cell> {
    const { table, results } = this.state;
    const result = results[c];
    if (!result?.winner || !input.trim()) return { value: "", state: "blank", why: result?.why || "No service passed for this column.", source: null, check: null };
    return this.#merit.fillCell(table, c, input.trim(), result, first && { first });
  }

  /** Empties what Merit filled in a column and in every column fed by it. The user's own answers stay. */
  #clearFrom(c: number, patch: Partial<SheetState>) {
    this.stop();
    const hit = new Set([c]);
    for (const [j, column] of (patch.table ?? this.state.table).columns.entries()) if (j && hit.has(column.from)) hit.add(j);
    this.#set({ ...patch, cells: this.state.cells.map((row) => row.map((cell, j) => (hit.has(j) ? null : cell))) });
  }

  #basisOf(c: number): string {
    const { table, without } = this.state;
    const { name, from } = table.columns[c]!;
    return JSON.stringify([name, table.columns[from]!.name, knownRows(table, c).map((r) => [table.rows[r]![from], table.rows[r]![c], table.also?.[at(r, c)] ?? []]), without[c]]);
  }
  #column<K extends "results" | "stages" | "trials">(key: K, c: number, value: SheetState[K][number]) {
    this.#set({ [key]: this.state[key].map((v, i) => (i === c ? value : v)) } as Partial<SheetState>);
  }

  async #resultFor(c: number, signal: AbortSignal): Promise<ColumnResult> {
    const basis = this.#basisOf(c);
    const old = this.state.results[c];
    if (old?.winner && this.#basis[c] === basis && !(this.#freeOnly && old.winner.ask.paid)) return old;
    this.#column("results", c, null);
    this.#column("trials", c, []);
    this.#column("stages", c, "finding");
    const backups: Promise<void>[] = [];
    const result = await this.#merit.examineColumn(this.state.table, c, {
      without: this.state.without[c],
      later: (job) => backups.push(job),
      onTrial: (trial) => {
        if (signal.aborted) return;
        this.#column("stages", c, "testing");
        this.#column("trials", c, [...this.state.trials[c]!, trial]);
      },
    });
    signal.throwIfAborted();
    this.#basis[c] = basis;
    this.#column("results", c, result);
    this.#column("stages", c, null);
    for (const job of backups) {
      const shown = job.then(() => { if (!signal.aborted) { this.#column("results", c, { ...result }); this.#column("stages", c, null); } });
      shown.catch(() => {});
      this.#backups.push(shown);
    }
    return result;
  }

  /** Checks a list without blanks. The first rows are taken as certain; the others are compared with what the winner says. */
  async check(): Promise<void> {
    this.#renew();
    const { signal } = this.#stop;
    const { table } = this.state;
    this.#set({ running: true, error: null, found: null });
    try {
      const parts = await Promise.all(table.columns.flatMap((_, c) => (c ? [checkList(table, c, knownRows(table, c).slice(0, KNOWN_NEEDED), this.#ports, { signal, freeOnly: this.#freeOnly })] : [])));
      if (!signal.aborted) this.#set({ running: false, found: { wrong: parts.flatMap((p) => p.wrong), checked: parts.reduce((n, p) => n + p.checked, 0), why: parts.find((p) => p.why)?.why ?? "" } });
    } catch (error) {
      if (!signal.aborted) this.#set({ running: false, error: error instanceof Stopped ? error.message : "Something interrupted this. Your list is safe. Try again." });
    }
  }

  /** Fills blanks, in one row or everywhere. Columns take their exams together; rows fill as answers arrive. */
  async run(only?: number): Promise<void> {
    this.#renew();
    const { signal } = this.#stop;
    const { table } = this.state;
    const blank = (r: number, c: number) => c > 0 && !table.rows[r]![c]!.trim() && (!this.state.cells[r]![c] || this.state.cells[r]![c]!.state === "blank");
    const todo = table.rows.map((row, r) => (row[0]?.trim() && (only === undefined || only === r) ? table.columns.map((_, c) => c).filter((c) => blank(r, c)) : []));
    const columns = [...new Set(todo.flat())].sort();
    if (!columns.length) return;
    this.#backups = [];
    this.#set({ running: true, error: null, waiting: new Set(todo.flatMap((cs, r) => cs.map((c) => at(r, c)))) });
    const place = (r: number, c: number, cell: Cell) => {
      if (signal.aborted) return;
      const waiting = new Set(this.state.waiting);
      waiting.delete(at(r, c));
      // The user may have changed the row meanwhile. Then this answers a question nobody asks any more.
      const now = this.state.table.rows[r];
      const { from } = table.columns[c]!;
      if (!now || now[from] !== table.rows[r]![from] || now[0] !== table.rows[r]![0] || now[c]) return this.#set({ waiting });
      const names = table.columns.map((x) => x.name);
      this.#set({ waiting, cells: this.state.cells.map((row, i) => (i === r ? (settleRow(row.map((old, j) => (j === c ? cell : old)), names) as (Cell | null)[]) : row)) });
    };
    try {
      const results = new Map(columns.map((c) => [c, this.#resultFor(c, signal)]));
      // One failure is reported below; the others must not surface as unhandled.
      for (const job of results.values()) job.catch(() => {});
      await Promise.all(
        todo.map(async (cs, r) => {
          const jobs = new Map<number, Promise<Cell>>();
          for (const c of cs) {
            const { from } = table.columns[c]!;
            const job = (async () => {
              const upstream = from ? await jobs.get(from) : undefined;
              const result = await results.get(c)!;
              const input = table.rows[r]![from]!.trim() || upstream?.value || this.state.cells[r]![from]?.value || "";
              const source = from && !table.rows[r]![from]!.trim() ? (upstream ?? this.state.cells[r]![from]) : null;
              const cell = result.winner ? await this.#merit.fillCell(table, c, input, result, { first: (early) => place(r, c, early), ...(source && { origin: source.source, parent: { state: source.state, name: table.columns[from]!.name } }) }) : { value: "", state: "blank" as const, why: result.why, source: null, check: null };
              place(r, c, cell);
              return cell;
            })();
            job.catch(() => {});
            jobs.set(c, job);
          }
          await Promise.all(jobs.values());
        }),
      );
      await Promise.all(this.#backups);
    } catch (error) {
      if (signal.aborted) return;
      this.#stop.abort();
      this.#set({ error: error instanceof Stopped ? error.message : "Something interrupted this. Your list is safe. Try again.", stages: this.state.stages.map(() => null) });
      if (!(error instanceof Stopped)) console.error(error);
    }
    if (!signal.aborted || this.state.running) this.#set({ running: false, waiting: new Set() });
  }
}
