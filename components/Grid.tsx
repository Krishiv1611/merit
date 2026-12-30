"use client";
import { Fragment, useState, type FormEvent } from "react";
import { at, type Sheet, type SheetState } from "@/lib/sheet";
import { reason } from "@/lib/board";
import { KNOWN_NEEDED, knownRows } from "@/lib/table";
import type { Open } from "./App";

type Props = { sheet: Sheet; state: SheetState; open: Open; onOpen: (o: Open) => void };

export function Grid({ sheet, state, open, onOpen }: Props) {
  const { table } = state;
  const [adding, setAdding] = useState("");
  const first = table.columns[0]!.name || "row";
  const firstFound = table.rows.findIndex((row) => row[0]?.trim() && row.some((v, c) => c > 0 && !v.trim()));
  const add = (event: FormEvent) => {
    event.preventDefault();
    if (!adding.trim()) return;
    sheet.addRow(adding);
    setAdding("");
    void sheet.run(sheet.state.table.rows.length - 1);
  };
  return (
    <div className="sheet">
      <div className="scroll">
        <table>
          <thead>
            <tr>
              {table.columns.map((column, c) => (
                <th key={c} scope="col">
                  {c === 0 ? (
                    <span className="head"><span className="name">{column.name}</span></span>
                  ) : (
                    <button className="head" onClick={() => onOpen({ kind: "column", c })} aria-pressed={open?.kind === "column" && open.c === c}>
                      <span className="name">{column.name}</span>
                      <Status state={state} c={c} />
                    </button>
                  )}
                </th>
              ))}
              <th className="end"><span className="sr">Remove</span></th>
            </tr>
          </thead>
          <tbody>
            {table.rows.map((row, r) => (
              <Fragment key={r}>
              {(r === 0 && firstFound !== 0) && <tr className="group"><th scope="rowgroup" colSpan={table.columns.length + 1}>You know these</th></tr>}
              {r === firstFound && <tr className="group"><th scope="rowgroup" colSpan={table.columns.length + 1}>Found for you</th></tr>}
              <tr>
                {row.map((typed, c) => (
                  <td key={c}>
                    <Slot {...{ sheet, state, r, c, typed, onOpen }} chosen={open?.kind === "cell" && open.r === r && open.c === c} />
                  </td>
                ))}
                <td className="end">
                  {table.rows.length > 1 && <button className="remove" onClick={() => { onOpen(null); sheet.removeRow(r); }} aria-label={`Remove ${row[0] || "this row"}`}>×</button>}
                </td>
              </tr>
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>
      <form className="add" onSubmit={add}>
        <input value={adding} onChange={(e) => setAdding(e.target.value)} placeholder={`Add a ${first.toLowerCase()}…`} aria-label={`Add a ${first.toLowerCase()}`} maxLength={80} autoComplete="off" enterKeyHint="go" />
        <button className="primary" disabled={!adding.trim() || state.running}>Add</button>
      </form>
    </div>
  );
}

/** One line under a column's name: who has the job, or what is happening. */
function Status({ state, c }: { state: SheetState; c: number }) {
  const { results, stages, trials, table } = state;
  const result = results[c];
  const known = knownRows(table, c).length;
  if (stages[c] === "finding") return <span className="status">Finding services…</span>;
  if (stages[c] === "testing" && !result?.winner) return <span className="status">{trials[c]!.at(-1)?.name} {trials[c]!.at(-1)?.verdict === "passed" ? "passed" : "is out"}…</span>;
  if (result?.winner) return <span className="status good">{result.winner.ask.name}<span aria-hidden> · </span>has the job</span>;
  if (known < KNOWN_NEEDED) return <span className="status">Needs {KNOWN_NEEDED - known} more you know</span>;
  if (result) return <span className="status bad">No service passed</span>;
  return <span className="status">Ready</span>;
}

type SlotProps = { sheet: Sheet; state: SheetState; r: number; c: number; typed: string; chosen: boolean; onOpen: (o: Open) => void };

function Slot({ sheet, state, r, c, typed, chosen, onOpen }: SlotProps) {
  const cell = state.cells[r]?.[c];
  const suggestion = state.suggested[at(r, c)];
  const label = `${state.table.columns[c]!.name} for ${state.table.rows[r]![0] || "this row"}`;
  if (state.waiting.has(at(r, c))) return <span className="wait" aria-label={`Finding ${label}`} />;
  if (!typed && cell) {
    return (
      <button className="cell" data-state={cell.state} aria-pressed={chosen} onClick={() => onOpen({ kind: "cell", r, c })}>
        <span className="value">{cell.value || "Not found"}</span>
        {cell.state === "blank" && cell.why && <span className="because">{reason(cell)}</span>}
        {cell.state === "doubted" && <span className="flag">In doubt. {reason(cell)}</span>}
        {(cell.state === "confirmed" || cell.state === "single") && <span className="because">{cell.state === "confirmed" ? "Two sources" : "One source"}</span>}
      </button>
    );
  }
  if (!typed && suggestion) {
    return (
      <span className="suggestion">
        <span className="value">{suggestion}</span>
        <button onClick={() => sheet.keep(r, c, suggestion)} aria-label={`Keep ${suggestion}`}>Keep</button>
        <button className="no" onClick={() => sheet.type(r, c, "")} aria-label={`Drop ${suggestion}`}>Drop</button>
      </span>
    );
  }
  return <input className="typed" value={typed} onChange={(e) => sheet.type(r, c, e.target.value)} aria-label={label} placeholder={c ? "" : "Type a name"} maxLength={80} autoComplete="off" spellCheck={false} />;
}
