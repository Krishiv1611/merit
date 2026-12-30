"use client";
import { useEffect, useRef, useState } from "react";
import type { Sheet, SheetState } from "@/lib/sheet";
import { LIMITS } from "@/lib/table";
import type { LogLine, Trial } from "@/lib/types";
import { mentions } from "@/lib/value";

const seconds = (ms: number) => `${(ms / 1000).toFixed(1)} s`;

/** Slides in beside the table on a wide screen, and up from the bottom on a phone. */
export function Panel({ children, onClose, label }: { children: React.ReactNode; onClose: () => void; label: string }) {
  const panel = useRef<HTMLElement>(null);
  const back = useRef<Element | null>(null);
  useEffect(() => {
    back.current = document.activeElement;
    panel.current?.focus({ preventScroll: true });
    const key = (e: KeyboardEvent) => e.key === "Escape" && !document.querySelector("dialog[open]") && onClose();
    addEventListener("keydown", key);
    return () => {
      removeEventListener("keydown", key);
      if (back.current instanceof HTMLElement) back.current.focus({ preventScroll: true });
    };
    // Focus moves once, when the panel opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <>
      <div className="shade" onClick={onClose} />
      <aside className="panel" ref={panel} tabIndex={-1} aria-label={`Details: ${label}`}>
        <button className="close" onClick={onClose} aria-label="Close">×</button>
        {children}
      </aside>
    </>
  );
}

/** Highlights the answer inside the words it came from. */
function Words({ text, value }: { text: string; value: string | null }) {
  const start = value ? text.toLowerCase().indexOf(value.toLowerCase()) : -1;
  return (
    <blockquote>
      {start < 0 ? text : <>{text.slice(0, start)}<mark>{text.slice(start, start + value!.length)}</mark>{text.slice(start + value!.length)}</>}
    </blockquote>
  );
}

type CellProps = { sheet: Sheet; state: SheetState; r: number; c: number; onColumn: () => void; onClose: () => void };
const SAID = { confirmed: "Two sources", single: "One source", doubted: "In doubt", blank: "Not found" } as const;

export function CellPanel({ sheet, state, r, c, onColumn, onClose }: CellProps) {
  const cell = state.cells[r]?.[c];
  const column = state.table.columns[c];
  const [mine, setMine] = useState("");
  if (!cell || !column) return <p className="hint">This answer has changed. Choose another cell.</p>;
  const keep = (text: string) => { sheet.keep(r, c, text); onClose(); };
  return (
    <>
      <p className="over">{state.table.rows[r]![0]} · {column.name}</p>
      <h2>{cell.value || "Not found"}</h2>
      <p className="state" data-state={cell.state}>{SAID[cell.state]}</p>
      <p>{cell.why}</p>
      {cell.rejected && <p className="hint">So {cell.rejected} is not shown as the answer.</p>}
      {cell.source && (
        <section>
          <h3>{cell.source.name} said</h3>
          <Words text={cell.source.words} value={cell.value} />
          <dl>
            <dt>Asked</dt><dd><code>{JSON.stringify(cell.source.sent.query ?? cell.source.sent.path_params ?? cell.source.sent.body)}</code></dd>
            <dt>Route</dt><dd><code>{cell.source.sent.route_id}</code></dd>
            <dt>Read from</dt><dd>{cell.source.where}</dd>
            <dt>Took</dt><dd>{cell.source.from ? `Reused a reply from ${new Date(cell.source.from).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}` : seconds(cell.source.ms)}</dd>
          </dl>
        </section>
      )}
      {cell.check && (
        <section>
          <h3>{cell.check.agrees ? "Also said by" : "Not so, says"} {cell.check.name}</h3>
          <Words text={cell.check.words} value={cell.check.agrees ? cell.value : cell.check.answer} />
        </section>
      )}
      <section>
        <h3>Know better?</h3>
        <form className="inline" onSubmit={(e) => { e.preventDefault(); if (mine.trim()) keep(mine); }}>
          <input value={mine} onChange={(e) => setMine(e.target.value)} placeholder="Type the right answer" aria-label="Your answer" maxLength={LIMITS.cell} />
          <button className="secondary" disabled={!mine.trim()}>Use mine</button>
        </form>
        {cell.value && <button className="link" onClick={() => keep(cell.value)}>This is right. Count it as mine</button>}
        <button className="link" onClick={onColumn}>See how {column.name} was decided</button>
      </section>
    </>
  );
}

const VERDICT: Record<Trial["verdict"], string> = { passed: "Passed", wrong: "Out", unproven: "Not proven", unavailable: "Didn't answer" };

export function ColumnPanel({ sheet, state, c }: { sheet: Sheet; state: SheetState; c: number }) {
  const column = state.table.columns[c];
  if (!column) return null;
  const result = state.results[c];
  const trials = result?.trials ?? state.trials[c] ?? [];
  const without = state.without[c] ?? [];
  const over = result?.services.filter((s) => !s.asks.length) ?? [];
  return (
    <>
      <p className="over">Column</p>
      <input className="rename" value={column.name} onChange={(e) => sheet.setColumn(c, { name: e.target.value.slice(0, LIMITS.name) })} aria-label="Column name" />
      {c > 1 && (
        <label className="pick">
          Looked up from
          <select value={column.from} onChange={(e) => sheet.setColumn(c, { from: Number(e.target.value) })}>
            {state.table.columns.slice(0, c).map((x, i) => <option key={i} value={i}>{x.name}</option>)}
          </select>
        </label>
      )}
      {result && !result.winner && <p>{result.why}</p>}
      {result?.winner && (
        <section>
          <h3>{result.winner.ask.name} has this job</h3>
          <p>{result.backup ? `${result.backup.ask.name} also passed and steps in if it fails.` : "No backup passed. If you take it out, Merit looks for another service and leaves the column blank if none gets your rows right."}</p>
          <button className="danger" onClick={() => sheet.takeOut(c)} disabled={state.running}>Take out {result.winner.ask.name}</button>
        </section>
      )}
      {without.length > 0 && (
        <p className="hint">You took out {without.map((id) => result?.services.find((s) => s.id === id)?.name ?? id).join(" and ")}. <button className="link inlinelink" onClick={() => sheet.bringBack(c)} disabled={state.running}>Bring back</button></p>
      )}
      {trials.length > 0 && (
        <section>
          <h3>The test, on rows you know</h3>
          <ul className="trials">
            {trials.map((t) => {
              const miss = t.marks.find((m) => !m.right && m.answer);
              return (
                <li key={t.service} data-verdict={t.verdict}>
                  <span><b>{t.name}</b> <span className="result">{VERDICT[t.verdict]}</span></span>
                  <span className="why">{t.why || `Got ${t.marks.filter((m) => m.right).map((m) => m.input).join(", ")} right.`}</span>
                  {t.verdict === "wrong" && miss && t.marks.some((m) => m.right) && (
                    <button className="link" onClick={() => sheet.accept(c, miss.input, miss.answer!)} disabled={state.running}>Count “{miss.answer}” as right for {miss.input}</button>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      )}
      {over.length > 0 && (
        <details>
          <summary>Produck also offered {over.length} that couldn&rsquo;t be asked</summary>
          <ul className="plain">{over.map((s) => <li key={s.id}><b>{s.name}</b> {s.passedOver}</li>)}</ul>
        </details>
      )}
      {result && <p className="hint">Searched Produck for {result.searches.map((s) => `“${s}”`).join(" and ")}. No service is named in Merit&rsquo;s code.</p>}
    </>
  );
}

export function LogPanel({ log, hasKey, onKey }: { log: LogLine[]; hasKey: boolean; onKey: () => void }) {
  return (
    <>
      <p className="over">Activity</p>
      <h2>{log.length ? `${log.filter((l) => l.kind === "call").length} calls, ${log.filter((l) => l.kind === "search").length} searches` : "Nothing yet"}</h2>
      <p>{log.length ? "Every search and call went through Produck, newest first." : "Every search and call Merit makes through Produck appears here as it happens."} {hasKey ? "Your own key is on, so paid services may be asked too." : "Only free services are asked."}</p>
      <button className="link" onClick={onKey}>{hasKey ? "Change or remove your key" : "Use your own Produck key, to include paid services"}</button>
      <ol className="log">
        {log.toReversed().map((l, i) => (
          <li key={log.length - i} data-ok={l.ok}>
            <span><b>{l.kind === "search" ? "Search" : l.service}</b> <span className="result">{l.note}</span></span>
            <span className="why">{l.what} · {seconds(l.ms)}</span>
          </li>
        ))}
      </ol>
    </>
  );
}

export function KeyPanel({ has, onKey }: { has: boolean; onKey: (key: string) => void }) {
  const [key, setKey] = useState("");
  return (
    <>
      <p className="over">Produck key</p>
      <h2>Run on your own key</h2>
      <p>With your own key there is no limit from us, and services that cost credits may be asked too. Produck can hold 25 of your credits for a day when a paid call fails. It stays in this tab, is sent only with your requests, and is gone when you close it.</p>
      <form className="stack" onSubmit={(e) => { e.preventDefault(); if (key.trim()) onKey(key.trim()); }}>
        <input type="password" value={key} onChange={(e) => setKey(e.target.value)} placeholder="Paste your Produck key" aria-label="Produck key" autoComplete="off" />
        <button className="primary" disabled={key.trim().length < 10}>Use this key</button>
      </form>
      <p><a href="https://agentic.tryproduck.com/quickstart" target="_blank" rel="noreferrer">Get a free key from Produck</a></p>
      {has && <button className="link" onClick={() => onKey("")}>Remove my key</button>}
    </>
  );
}

export function TakePanel({ onNote }: { onNote: (note: string) => void }) {
  const [origin, setOrigin] = useState("");
  useEffect(() => setOrigin(location.origin), []);
  const install = `claude mcp add --transport http merit ${origin}/mcp`;
  const copy = async (text: string, done: string) => {
    try { await navigator.clipboard.writeText(text); onNote(done); } catch { onNote("Your browser blocked copying. Select the text instead."); }
  };
  return (
    <>
      <p className="over">Use in your agent</p>
      <h2>Let your agent hold the audition</h2>
      <section>
        <h3>Two tools, no account</h3>
        <p><b>audition</b> takes a question and three answers you know. It returns the service that got them right, with a call that works. <b>fill_list</b> fills the blanks in a list.</p>
        <pre tabIndex={0}>{install}</pre>
        <button className="secondary" onClick={() => void copy(install, "Copied. Run it in your terminal.")}>Copy the command</button>
      </section>
    </>
  );
}
