"use client";
import { useEffect, useRef, useState } from "react";
import { LIMITS, parseCells, tableFromCells, type Table } from "@/lib/table";

const STARTS: { name: string; columns: { name: string; from: number }[]; hint: string }[] = [
  { name: "Companies", columns: [{ name: "Company", from: 0 }, { name: "Official website", from: 0 }, { name: "Headquarters city", from: 0 }, { name: "Country", from: 2 }], hint: "Spotify\nCanva\nNintendo\nPostman\nZerodha" },
  { name: "Cities", columns: [{ name: "City", from: 0 }, { name: "Country", from: 0 }, { name: "Time zone", from: 0 }], hint: "Jaipur\nOsaka\nLyon\nNairobi\nQuito" },
  { name: "Currencies", columns: [{ name: "Currency", from: 0 }, { name: "Value in INR", from: 0 }], hint: "USD\nGBP\nEUR\nSGD\nCHF" },
];

/** Starts a list from pasted cells, or from names and the columns the user wants. */
export function NewList({ onClose, onMake }: { onClose: () => void; onMake: (t: Table) => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [text, setText] = useState("");
  const [start, setStart] = useState(0);
  const [wanted, setWanted] = useState(STARTS[0]!.columns.slice(1).map((c) => c.name).join(", "));
  useEffect(() => dialog.current?.showModal(), []);

  const cells = parseCells(text);
  // More than one column means a header row came along with the paste.
  const pasted = cells.length > 1 && cells[0]!.length > 1 ? tableFromCells(cells) : null;
  const choose = (i: number) => { setStart(i); setWanted(STARTS[i]!.columns.slice(1).map((c) => c.name).join(", ")); };
  const make = () => {
    if (pasted) return onMake({ ...pasted, columns: pasted.columns.map((c, i) => ({ ...c, name: c.name || (i ? `Column ${i + 1}` : "Name") })) });
    const { columns } = STARTS[start]!;
    const names = wanted.split(",").map((w) => w.trim().slice(0, LIMITS.name)).filter(Boolean).slice(0, LIMITS.columns - 1);
    const all = [columns[0]!, ...names.map((name, i) => (columns[i + 1]?.name === name ? columns[i + 1]! : { name, from: 0 }))];
    const things = (cells.length ? cells.map((r) => r[0]!) : [""]).slice(0, LIMITS.rows);
    onMake({ columns: all, rows: things.map((t) => all.map((_, i) => (i ? "" : t.slice(0, LIMITS.cell)))) });
  };
  return (
    <dialog ref={dialog} className="dialog" onClose={onClose} onClick={(e) => e.target === dialog.current && dialog.current?.close()} aria-labelledby="new-title">
      <form method="dialog" onSubmit={(e) => { e.preventDefault(); make(); }}>
        <h2 id="new-title">New list</h2>
        <div className="segments" role="radiogroup" aria-label="Kind of list">
          {STARTS.map((s, i) => (
            <button type="button" role="radio" aria-checked={i === start} key={s.name} onClick={() => choose(i)}>{s.name}</button>
          ))}
        </div>
        <label>
          Paste names, or cells from a spreadsheet
          <textarea value={text} onChange={(e) => setText(e.target.value)} placeholder={STARTS[start]!.hint} rows={7} autoFocus spellCheck={false} />
        </label>
        {pasted ? (
          <p className="hint">Found {pasted.columns.length} columns and {pasted.rows.length} {pasted.rows.length === 1 ? "row" : "rows"}. The first line becomes the column names.</p>
        ) : (
          <label>
            What you want to know
            <input value={wanted} onChange={(e) => setWanted(e.target.value)} placeholder="Official website, Headquarters city" />
          </label>
        )}
        <div className="actions end">
          <button type="button" className="secondary" onClick={() => dialog.current?.close()}>Cancel</button>
          <button className="primary" disabled={!cells.length || (!pasted && !wanted.trim())}>Create</button>
        </div>
      </form>
    </dialog>
  );
}
