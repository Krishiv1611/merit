"use client";
import { useState, type FormEvent } from "react";
import { board, reason } from "@/lib/board";
import { callFor, fileFor } from "@/lib/call";
import type { Sheet, SheetState } from "@/lib/sheet";
import { KNOWN_NEEDED, knownRows } from "@/lib/table";
import type { Cell } from "@/lib/types";

type Props = { sheet: Sheet; state: SheetState; c: number; onColumn: (c: number) => void; onDetails: () => void; onNote: (note: string) => void };
type Tried = { input: string; cell: Cell; ms: number };

/** The audition for one column: who may be trusted with this question, and what the others said. */
export function Board({ sheet, state, c, onColumn, onDetails, onNote }: Props) {
  const { table, stages } = state;
  const column = table.columns[c]!;
  const kind = table.columns[column.from]!.name;
  const { winner, out, quiet } = board(state, c);
  const passed = state.results[c]?.winner;
  const why = state.results[c] && !passed ? state.results[c]!.why : "";
  const stage = stages[c];
  const wrong = out[0]?.said.find((m) => !m.right && m.answer !== null);
  const others = out.length + quiet.length - (wrong ? 1 : 0);
  const copy = async (text: string, done: string) => {
    try { await navigator.clipboard.writeText(text); onNote(done); } catch { onNote("Your browser blocked copying. Open the details and select the text."); }
  };
  return (
    <section className="board" aria-label="The audition">
      {table.columns.length > 2 && (
        <div className="segments" role="radiogroup" aria-label="Question">
          {table.columns.map((x, i) => i > 0 && <button key={i} role="radio" aria-checked={i === c} onClick={() => onColumn(i)}>{x.name}</button>)}
        </div>
      )}
      <h2>{column.name || "Your question"} of a {kind.toLowerCase() || "thing"}</h2>
      {winner && passed ? (
        <div className="won">
          <div className="winner">
            <p className="over">Trust this one</p>
            <p className="who">{winner.name}</p>
            <p className="score"><b>{winner.checks} of {winner.of}</b> cross-checks right, on your own examples</p>
            <TryOne key={`${c}:${passed.ask.service}:${table.columns[0]!.name}`} sheet={sheet} c={c} kind={kind} />
            <div className="actions">
              <button className="secondary" onClick={() => void copy(callFor(passed), "Copied. Run it with Produck's execute tool.")}>Copy this call</button>
              <button className="secondary" onClick={() => void copy(fileFor(passed), "Copied. Save it as lookup.mjs in any project.")}>Copy as a file</button>
              <button className="link quiet" onClick={() => sheet.takeOut(c)} disabled={state.running}>Take it out</button>
            </div>
          </div>
          <div className="others">
            {wrong && (
              <p className="wrong"><b>{out[0]!.name}</b> said <s>{wrong.answer}</s> for {wrong.input}. You said {wrong.known}.</p>
            )}
            {!wrong && <p className="hint">Nobody else got this far.</p>}
            {others > 0 && <button className="link" onClick={onDetails}>{others} more {others === 1 ? "was" : "were"} looked at</button>}
            {stage && <p className="hint" role="status">Still testing a backup…</p>}
          </div>
        </div>
      ) : (
        <div className="winner idle">
          <p className="score" role="status">
            {stage === "finding" ? "Searching Produck for services that could know this…" : stage === "testing" ? `Testing them on your answers… ${[...out, ...quiet].filter((x) => x.of || x.said.length || x.why).length} done` : why || (knownRows(table, c).length < KNOWN_NEEDED ? "Fill in three answers you know, and the audition can start." : "Ready. Start it with the button under your list.")}
          </p>
          {(out.length > 0 || quiet.length > 0) && <button className="link" onClick={onDetails}>See who was tested</button>}
          {(state.without[c]?.length ?? 0) > 0 && !stage && <button className="link" onClick={() => sheet.bringBack(c)}>Bring back who you took out</button>}
        </div>
      )}
    </section>
  );
}

/** The fourth example: something the winner has never seen, asked right away. */
function TryOne({ sheet, c, kind }: { sheet: Sheet; c: number; kind: string }) {
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [tried, setTried] = useState<Tried | null>(null);
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const asked = input.trim();
    if (!asked || busy) return;
    setBusy(true);
    const start = performance.now();
    try {
      let ms = 0;
      const cell = await sheet.tryOne(c, asked, (early) => { ms = performance.now() - start; setTried({ input: asked, cell: early, ms }); });
      setTried({ input: asked, cell, ms: ms || performance.now() - start });
    } catch (error) {
      setTried({ input: asked, cell: { value: "", state: "blank", why: error instanceof Error ? error.message : "That didn't work. Try again.", source: null, check: null }, ms: performance.now() - start });
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="try">
      <form onSubmit={(e) => void submit(e)}>
        <input value={input} onChange={(e) => setInput(e.target.value)} placeholder={`Try a ${kind.toLowerCase()} it hasn't seen`} aria-label={`Try a ${kind.toLowerCase()} it hasn't seen`} maxLength={80} autoComplete="off" enterKeyHint="go" />
        <button className="primary" disabled={busy || !input.trim()}>{busy ? "Asking…" : "Ask"}</button>
      </form>
      <p className="answer" role="status" data-state={tried?.cell.state}>
        {tried && (tried.cell.value ? <><b>{tried.cell.value}</b> <span>{tried.input}, in {(tried.ms / 1000).toFixed(1)} s, without another search{tried.cell.state === "doubted" ? `. In doubt: ${reason(tried.cell)}` : tried.cell.state === "confirmed" ? `. ${reason(tried.cell)}` : ""}</span></> : <><b>No answer</b> <span>{reason(tried.cell)}</span></>)}
      </p>
    </div>
  );
}
