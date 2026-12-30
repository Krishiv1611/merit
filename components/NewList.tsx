"use client";
import { useEffect, useRef, useState } from "react";
import { LIMITS, parseCells, tableFromCells, type Table } from "@/lib/table";

/** Kinds of things that free services know well, with columns that work. Any other word is fine too. */
const KINDS: Record<string, { wanted: string; hint: string }> = {
  Company: { wanted: "Headquarters city, Official website, Founded year", hint: "Spotify\nCanva\nInfosys\nZerodha" },
  City: { wanted: "Country, Time zone", hint: "Jaipur\nOsaka\nLyon\nQuito" },
  "Currency code": { wanted: "Name", hint: "USD\nEUR\nJPY\nINR" },
  Film: { wanted: "Directed by, Language", hint: "Inception\nParasite\nLagaan\nSpirited Away" },
  Book: { wanted: "Author, Language", hint: "Dune\nThe Alchemist\nAtomic Habits" },
  Software: { wanted: "License, Official website", hint: "PostgreSQL\nBlender\nRedis" },
  Country: { wanted: "Currency", hint: "Kenya\nPeru\nNorway" },
};

/** Starts a list from pasted cells, or from names and the columns the user wants. */
export function NewList({ onClose, onMake }: { onClose: () => void; onMake: (t: Table) => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [text, setText] = useState("");
  const [kind, setKind] = useState("Company");
  const [wanted, setWanted] = useState(KINDS.Company!.wanted);
  useEffect(() => dialog.current?.showModal(), []);

  const cells = parseCells(text);
  // More than one column means a header row came along with the paste.
  const pasted = cells.length > 1 && cells[0]!.length > 1 ? tableFromCells(cells) : null;
  const choose = (name: string) => {
    // A known kind brings its columns along, unless the user already wrote their own.
    if (KINDS[name] && (!wanted.trim() || Object.values(KINDS).some((k) => k.wanted === wanted))) setWanted(KINDS[name].wanted);
    setKind(name);
  };
  const make = () => {
    if (pasted) return onMake({ ...pasted, columns: pasted.columns.map((c, i) => ({ ...c, name: c.name || (i ? `Column ${i + 1}` : "Name") })) });
    const names = [kind.trim().slice(0, LIMITS.name) || "Name", ...wanted.split(",").map((w) => w.trim().slice(0, LIMITS.name)).filter(Boolean).slice(0, LIMITS.columns - 1)];
    // A country is easier to find for a city than for a company, when the city is there.
    const city = names.findIndex((name, i) => i > 0 && /\bcity\b/i.test(name));
    const all = names.map((name, i) => ({ name, from: city > 0 && i > city && /^country$/i.test(name) ? city : 0 }));
    const things = (cells.length ? cells.map((r) => r[0]!) : [""]).slice(0, LIMITS.rows);
    onMake({ columns: all, rows: things.map((t) => all.map((_, i) => (i ? "" : t.slice(0, LIMITS.cell)))) });
  };
  return (
    <dialog ref={dialog} className="dialog" onClose={onClose} onClick={(e) => e.target === dialog.current && dialog.current?.close()} aria-labelledby="new-title">
      <form method="dialog" onSubmit={(e) => { e.preventDefault(); make(); }}>
        <h2 id="new-title">Ask your own</h2>
        <label>
          What are they?
          <input value={kind} onChange={(e) => choose(e.target.value)} list="kinds" placeholder="Company" maxLength={LIMITS.name} />
          <datalist id="kinds">{Object.keys(KINDS).map((k) => <option key={k} value={k} />)}</datalist>
        </label>
        <label>
          Which ones? Paste names, or cells from a spreadsheet
          <textarea value={text} onChange={(e) => setText(e.target.value)} placeholder={KINDS[kind]?.hint ?? "One in each line"} rows={7} autoFocus spellCheck={false} />
        </label>
        {pasted ? (
          <p className="hint">Found {pasted.columns.length} columns and {pasted.rows.length} {pasted.rows.length === 1 ? "row" : "rows"}. The first line becomes the column names.</p>
        ) : (
          <label>
            What do you want to know?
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
