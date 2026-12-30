/** Records the table shown when the app opens. Real services, saved once with its date. Free services only. Run: FREE=1 OPENING=1 pnpm exam --live */
import { writeFileSync } from "node:fs";
import { Merit, settleRow } from "@/lib/merit";
import type { Table } from "@/lib/table";
import type { Cell, ColumnResult } from "@/lib/types";
import type { savedPorts } from "./ports";

export const OPENING: Table = {
  columns: [{ name: "Company", from: 0 }, { name: "Official website", from: 0 }, { name: "Headquarters city", from: 0 }, { name: "Country", from: 2 }],
  rows: [
    ["Spotify", "spotify.com", "Stockholm", "Sweden"],
    ["Canva", "canva.com", "Sydney", "Australia"],
    ["Infosys", "infosys.com", "Bengaluru", "India"],
    ["Zerodha", "", "", ""],
    ["Shopify", "", "", ""],
    ["Freshworks", "", "", ""],
    ["Zyqvorn Labs", "", "", ""],
  ],
};

export async function recordOpening({ ports, counts }: ReturnType<typeof savedPorts>, file: string) {
  const merit = new Merit({ ports, freeOnly: true });
  const table = OPENING;
  const results: (ColumnResult | null)[] = [null];
  const cells: (Cell | null)[][] = table.rows.map(() => table.columns.map(() => null));
  for (let col = 1; col < table.columns.length; col++) {
    const { name, from } = table.columns[col]!;
    const result = await merit.examineColumn(table, col);
    results.push(result);
    console.log(`\n## ${name}: ${result.winner?.ask.name ?? "none"} / ${result.backup?.ask.name ?? "no backup"} ${result.why}`);
    for (const t of result.trials) console.log("  ", t.verdict, t.name, t.why);
    for (const [r, row] of table.rows.entries()) {
      if (row[col]) continue;
      const input = row[from] || cells[r]![from]?.value || "";
      cells[r]![col] = await merit.fillCell(table, col, input, result, from && cells[r]![from] ? { origin: cells[r]![from]!.source, parent: { state: cells[r]![from]!.state, name: table.columns[from]!.name } } : {});
    }
  }
  const settled = cells.map((row) => settleRow(row, table.columns.map((c) => c.name)));
  for (const [r, row] of settled.entries()) for (const [c, cell] of row.entries()) if (cell) console.log(`   ${cell.state.padEnd(11)} ${table.rows[r]![0]}, ${table.columns[c]!.name}: ${cell.value || "-"} | ${cell.why}`);
  console.log("calls", JSON.stringify(counts));
  // Signatures belong to one server's key, so the server signs these again when the page loads.
  const unsigned = JSON.parse(JSON.stringify(results), (k, v) => (k === "sig" ? "" : v));
  writeFileSync(file, `${JSON.stringify({ recordedAt: new Date().toISOString(), table, results: unsigned, cells: settled }, null, 1)}\n`);
}
