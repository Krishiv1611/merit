"use client";
import { useState } from "react";
import recorded from "@/data/audition.json";
import { Duck } from "./Duck";
import { when } from "@/lib/narrate";

type Said = { input: string; known: string; answer: string | null; right: boolean };
type Candidate = { name: string; route: string; verdict: string; said: Said[]; why: string };
type Held = { winner: Candidate | null; backup: { name: string; route: string; checks: { input: string; answer: string | null; right: boolean }[] } | null; others: Candidate[]; why: string };
const QUESTION = { want: "Country", kind: "City", known: [["Jaipur", "India"], ["Osaka", "Japan"], ["Lyon", "France"]] };

/** Where the understudies come from: Produck's search says who could do the job, and each is tried on answers we know. */
export function Audition() {
  const [held, setHeld] = useState<Held>(recorded.held as Held);
  const [at, setAt] = useState<string | null>(recorded.at);
  const [state, setState] = useState<"idle" | "busy" | "failed">("idle");
  const hold = async () => {
    setState("busy");
    try {
      const response = await fetch("/mcp", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "audition", arguments: QUESTION } }), signal: AbortSignal.timeout(58_000) });
      const { result } = await response.json();
      if (!result || result.isError) throw new Error();
      const next = JSON.parse(result.content[0].text) as Held;
      if (!next.winner) throw new Error();
      setHeld(next); setAt(null); setState("idle");
    } catch { setState("failed"); }
  };
  const cast = [
    ...(held.winner ? [{ ...held.winner, part: "Gets the part" }] : []),
    ...(held.backup ? [{ name: held.backup.name, said: held.backup.checks, why: "", part: "Understudy" }] : []),
    ...held.others.filter((o) => o.name !== held.backup?.name).map((o) => ({ ...o, part: "" })),
  ];
  const heard = cast.filter((c) => c.part || c.said.some((s) => s.answer));
  const silent = cast.filter((c) => !heard.includes(c));
  return (
    <section className="audition">
      <h2 className="then">Where do understudies come from?</h2>
      <p>An audition. Merit asks Produck who could tell <b>which country a city is in</b>, then tries each one on Jaipur, Osaka and Lyon. No service is named in advance.</p>
      <ul className="line" data-busy={state === "busy" || undefined}>
        {heard.map((c) => (
          <li key={c.name}>
            <Duck quiet={!c.part} wig={c.part === "Understudy"} />
            <p className="who">{c.name}</p>
            <p className="verdict" data-good={c.part ? true : undefined}>{c.part || "Not this time"}</p>
            <p className="hint">{c.said.some((s) => s.answer) ? c.said.map((s) => (s.answer ? `${s.input}: ${s.answer}` : `${s.input}: no answer`)).join(". ") : c.why}</p>
          </li>
        ))}
      </ul>
      {silent.length > 0 && <p className="hint">Also asked, or passed over: {silent.map((c) => `${c.name} (${c.why.replace(/\.$/, "") || "no answer"})`).join("; ")}.</p>}
      <div className="actions">
        <button className="secondary" onClick={() => void hold()} disabled={state === "busy"}>{state === "busy" ? "Holding it. This can take 40 seconds…" : "Hold an audition now"}</button>
        <p className="hint" role="status">{state === "failed" ? "It couldn't be held right now, so this is the recorded one." : at ? `Recorded ${when(at)}.` : "Held just now."}</p>
      </div>
    </section>
  );
}
