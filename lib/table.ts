/** The user's list. Column 0 is what they have; every other column is something they want, looked up from another column. */
export type Column = { name: string; from: number };
export type Table = {
  columns: Column[];
  rows: string[][];
  /** Other spellings the user accepted for an answer of theirs, by "row:column", such as Surry Hills for Sydney. */
  also?: Record<string, string[]>;
};

export const LIMITS = { columns: 5, rows: 20, cell: 80, name: 40 };
/** Two known rows teach Merit where a service keeps its answer. A third proves it. */
export const KNOWN_NEEDED = 3;

export const knownRows = (table: Table, col: number): number[] =>
  table.rows.flatMap((row, i) => (row[col]?.trim() && row[table.columns[col]!.from]?.trim() ? [i] : []));

/** Checks a table from outside. Returns a clean copy, or a sentence saying what to fix. */
export function checkTable(input: unknown): Table | string {
  const t = input as { columns?: unknown; rows?: unknown } | null;
  if (!Array.isArray(t?.columns) || !Array.isArray(t?.rows)) return "That is not a table.";
  if (t.columns.length < 2) return "Add at least one column to fill in.";
  if (t.columns.length > LIMITS.columns) return `Use at most ${LIMITS.columns} columns.`;
  if (t.rows.length > LIMITS.rows) return `Use at most ${LIMITS.rows} rows.`;
  const clean = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");
  const columns = t.columns.map((c: { name?: unknown; from?: unknown }, i) => ({
    name: clean(c?.name, LIMITS.name),
    from: i > 0 && Number.isInteger(c?.from) && (c.from as number) >= 0 && (c.from as number) < i ? (c.from as number) : 0,
  }));
  if (columns.some((c) => !c.name)) return "Give every column a name.";
  const rows = t.rows
    .map((r) => columns.map((_, i) => clean(Array.isArray(r) ? r[i] : "", LIMITS.cell)))
    .filter((r) => r.some(Boolean));
  return rows.length ? { columns, rows } : "Add some rows first.";
}

/** Reads cells pasted from a spreadsheet (tabs) or a CSV file, including quoted cells. */
export function parseCells(text: string): string[][] {
  const tab = text.includes("\t") ? "\t" : ",";
  const rows: string[][] = [[]];
  let cell = "";
  let quoted = false;
  const endCell = () => { rows.at(-1)!.push(cell.trim()); cell = ""; };
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!;
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"' && !cell.trim()) { quoted = true; cell = ""; }
    else if (c === tab) endCell();
    else if (c === "\n") { endCell(); rows.push([]); }
    else if (c !== "\r") cell += c;
  }
  endCell();
  return rows.filter((r) => r.some(Boolean));
}

export function tableFromCells(cells: string[][]): Table | null {
  const [head, ...body] = cells;
  if (!head || !body.length) return null;
  const width = Math.min(Math.max(head.length, 2), LIMITS.columns);
  return {
    columns: Array.from({ length: width }, (_, i) => ({ name: (head[i] ?? "").slice(0, LIMITS.name), from: 0 })),
    rows: body.slice(0, LIMITS.rows).map((r) => Array.from({ length: width }, (_, i) => (r[i] ?? "").slice(0, LIMITS.cell))),
  };
}

/** Stops a value from running as a formula when the file is opened in a spreadsheet. */
const inert = (v: string) => (/^[=+@]|^-(?![\d.])/.test(v) ? `'${v}` : v);
export const toTsv = (cells: string[][]) => cells.map((r) => r.map((v) => inert(v.replace(/[\t\r\n]+/g, " "))).join("\t")).join("\n");
export const toCsv = (cells: string[][]) => cells.map((r) => r.map((v) => `"${inert(v).replaceAll('"', '""')}"`).join(",")).join("\r\n");
