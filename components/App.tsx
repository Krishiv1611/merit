"use client";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { fetchSuggestions, serverPorts } from "@/lib/client";
import { Sheet, at, type Opening } from "@/lib/sheet";
import { KNOWN_NEEDED, knownRows, toCsv, toTsv } from "@/lib/table";
import { STARTS } from "@/data/starts";
import { ExamStrip } from "./ExamStrip";
import { Grid } from "./Grid";
import { NewList } from "./NewList";
import { CellPanel, ColumnPanel, KeyPanel, LogPanel, Panel, TakePanel } from "./Panels";

export type Open = { kind: "cell"; r: number; c: number } | { kind: "column"; c: number } | { kind: "log" } | { kind: "key" } | { kind: "take" } | null;

export function App({ opening }: { opening: Opening }) {
  const ownKey = useRef("");
  const [sheet] = useState(() => new Sheet(serverPorts(() => ownKey.current), opening));
  const state = useSyncExternalStore(sheet.subscribe, sheet.snapshot, sheet.snapshot);
  const [open, setOpen] = useState<Open>(null);
  const [making, setMaking] = useState(false);
  const [hasKey, setHasKey] = useState(false);
  const [note, setNote] = useState("");
  const [thinking, setThinking] = useState(false);
  /** The ready list on screen. Null once the user makes a list of their own, which a ready one must not replace. */
  const [ready, setReady] = useState<{ note: string } | null>({ note: "" });

  useEffect(() => {
    if (!note) return;
    const timer = setTimeout(() => setNote(""), 2600);
    return () => clearTimeout(timer);
  }, [note]);

  const { table } = state;
  const things = table.rows.filter((row) => row[0]?.trim());
  const blanks = things.length > 0 && table.rows.some((row, r) => row[0]?.trim() && row.some((_, c) => c > 0 && !sheet.value(r, c)));
  const untried = table.rows.some((row, r) => row[0]?.trim() && row.some((v, c) => c > 0 && !v.trim() && !state.cells[r]?.[c]));
  const short = table.columns.flatMap((_, c) => (c && knownRows(table, c).length < KNOWN_NEEDED ? [c] : []));
  const pending = Object.keys(state.suggested).length;

  const suggest = async () => {
    const rows = table.rows.flatMap((row, r) => (row[0]?.trim() ? [r] : [])).slice(0, 4);
    setThinking(true);
    try {
      const answers = await fetchSuggestions(table.columns.slice(1).map((c) => c.name), rows.map((r) => table.rows[r]![0]!));
      const found: Record<string, string> = {};
      rows.forEach((r, i) => answers[i]?.forEach((v, j) => { if (v && !table.rows[r]![j + 1]!.trim()) found[at(r, j + 1)] = v; }));
      sheet.suggest(found);
      setNote(Object.keys(found).length ? "Check each suggestion before you keep it." : "No suggestions this time. Type three answers you know.");
    } catch (error) {
      setNote(error instanceof Error ? error.message : "No suggestions right now.");
    } finally {
      setThinking(false);
    }
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(toTsv(sheet.values()));
      setNote("Copied. Paste it into your spreadsheet.");
    } catch {
      setNote("Your browser blocked copying. Download the CSV instead.");
    }
  };
  const download = () => {
    const url = URL.createObjectURL(new Blob(["\ufeff", toCsv(sheet.values())], { type: "text/csv" }));
    Object.assign(document.createElement("a"), { href: url, download: "merit-list.csv" }).click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const tryOne = (start: (typeof STARTS)[number]) => {
    setOpen(null);
    setReady(start);
    sheet.load(start.table);
    void sheet.run();
  };

  return (
    <div className="app" data-panel={open ? "open" : undefined}>
      <header className="bar">
        <span className="brand">Merit</span>
        <nav aria-label="List">
          <button onClick={() => setMaking(true)}>New list</button>
          <button onClick={() => void copy()}>Copy</button>
          <button onClick={download}>Download</button>
          <button onClick={() => setOpen({ kind: "take" })}>Use in Claude</button>
          <button onClick={() => setOpen({ kind: "log" })}>Activity</button>
          <button onClick={() => setOpen({ kind: "key" })}>{hasKey ? "Your key is on" : "Use your key"}</button>
        </nav>
      </header>

      <main>
        <div className="intro">
          <h1>Show it three. It fills in the rest.</h1>
          <p>
            Merit searches <b>Produck</b> for services, tests them on the rows you know (<b className="yours">blue</b>), and lets only the ones that get them right fill in the rest.
          </p>
        </div>

        {state.error && (
          <div className="alert" role="alert">
            <span>{state.error}</span>
            <button onClick={() => setOpen({ kind: "key" })}>Use your key</button>
            <button onClick={() => sheet.dismiss()}>Dismiss</button>
          </div>
        )}

        <ExamStrip state={state} onOpen={setOpen} />
        <Grid sheet={sheet} state={state} open={open} onOpen={setOpen} />

        <div className="foot">
          <div className="actions">
            {state.running ? (
              <button className="secondary" onClick={() => sheet.stop()}>Stop</button>
            ) : (
              blanks && <button className={untried ? "primary" : "secondary"} onClick={() => void sheet.run()} disabled={!!pending}>{untried ? "Fill in the rest" : "Try the blanks again"}</button>
            )}
            {!state.running && short.length > 0 && things.length >= KNOWN_NEEDED && !pending && (
              <button className="secondary" onClick={() => void suggest()} disabled={thinking}>{thinking ? "Thinking…" : "Suggest answers to check"}</button>
            )}
            {pending > 0 && <span className="hint">{pending} {pending === 1 ? "suggestion" : "suggestions"} to check. Keep the ones that are right.</span>}
          </div>
          {state.recordedAt && !state.log.length && <p className="hint">This list was filled in by live services on <When iso={state.recordedAt} />. Add a company to see it work now.</p>}
          {ready && (
            <div className="starts">
              <span className="hint">{ready.note || "Or watch a whole list being filled in:"}</span>
              <div className="actions">
                {STARTS.map((s) => (
                  <button key={s.name} className="secondary" onClick={() => tryOne(s)} disabled={state.running}>Try {s.name}{s.free && <span className="free"> free</span>}</button>
                ))}
              </div>
            </div>
          )}
        </div>
      </main>

      {open && (
        <Panel onClose={() => setOpen(null)} label={open.kind}>
          {open.kind === "cell" && <CellPanel sheet={sheet} state={state} r={open.r} c={open.c} onColumn={() => setOpen({ kind: "column", c: open.c })} onClose={() => setOpen(null)} />}
          {open.kind === "column" && <ColumnPanel sheet={sheet} state={state} c={open.c} />}
          {open.kind === "log" && <LogPanel log={state.log} />}
          {open.kind === "take" && <TakePanel state={state} onNote={setNote} />}
          {open.kind === "key" && <KeyPanel has={hasKey} onKey={(key) => { ownKey.current = key; setHasKey(!!key); sheet.dismiss(); setOpen(null); setNote(key ? "Your key is on. It stays in this tab." : "Your key was removed."); }} />}
        </Panel>
      )}
      {making && <NewList onClose={() => setMaking(false)} onMake={(t) => { sheet.load(t); setReady(null); setMaking(false); setOpen(null); }} />}
      <div className="toast" role="status" data-on={note ? "" : undefined}>{note}</div>
    </div>
  );
}

function When({ iso }: { iso: string }) {
  // Written on the server in one fixed zone, so the page doesn't change when it wakes up.
  return <time dateTime={iso}>{new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "long", year: "numeric", hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" })} IST</time>;
}
