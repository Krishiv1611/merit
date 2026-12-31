"use client";
import { useRef, useState } from "react";
import saved from "@/data/show.json";
import { seconds, when } from "@/lib/narrate";
import { inBrowser } from "@/lib/offline";
import { DOLLARS, lie, type Kept, type Lie, type Show } from "@/lib/show";
import { Failed } from "@/public/understudy.mjs";

const shipped = saved as unknown as Kept;
const KEY = 'rate:{"from":"USD","to":"INR"}';
const rupees = (rate: number) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" }).format(rate * DOLLARS);

function Letter({ over, name, price, mark, held }: { over: string; name: string; price: string | null; mark?: "bad" | "good"; held?: string }) {
  return (
    <article className="letter" data-mark={mark}>
      <h2 className="over">{over}</h2>
      <p className="subject">Your ticket for booking 7315</p>
      {price ? <p>Hi {name}, your ticket costs {mark ? <mark>{price}</mark> : <b>{price}</b>}. Please pay by Friday. See you there!</p> : <p>{held}</p>}
      <span className="stamp">NOT SENT</span>
    </article>
  );
}

/** One email. The visitor makes the exchange rate lie, and reads what an app would have sent to a customer. */
export function Opening({ rate }: { rate: Show["rate"] }) {
  const [typed, setTyped] = useState("");
  const [lied, setLied] = useState<Lie | null>(null);
  const [busy, setBusy] = useState(false);
  const right = useRef({ rate: (shipped[KEY]!.value as { rate: number }).rate, at: shipped[KEY]!.at });
  // The stage below asks Frankfurter for today's rate as soon as the page is open. No need to ask twice.
  if (rate && "by" in rate && rate.by !== "understudy" && rate.value.to === "INR") right.current = { rate: rate.value.rate, at: rate.at };
  const name = typed.trim() || "Asha";

  const press = async () => {
    if (lied) return setLied(null);
    setBusy(true);
    try {
      const response = await fetch("/api/show", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ lie: true }), signal: AbortSignal.timeout(25_000) });
      if (!response.ok) throw new Error();
      setLied(await response.json());
    } catch {
      const ask = async () => { throw new Failed("can't be asked: there is no internet"); };
      setLied(await lie({ ask, keep: inBrowser, saved: shipped }));
    } finally { setBusy(false); }
  };
  const safe = lied && "by" in lied.rate ? lied.rate : null;
  const old = safe?.by === "last good reply";

  return (
    <section className="opening">
      <div className="intro">
        <h1>Would you send this email?</h1>
        <p>{lied?.said ? <>The service still said <b>200 OK</b>. We only moved the decimal point.</> : lied ? <>One decimal point in the wrong place, and a service still says <b>200 OK</b>.</> : "An app wrote it, with today’s exchange rate from a service. The service can be wrong, and nobody would notice."}</p>
      </div>
      <div className="letters" data-two={lied ? "" : undefined}>
        {lied ? (
          <>
            <Letter over="Your app" name={name} price={rupees(lied.said ?? right.current.rate / 100)} mark="bad" />
            <Letter over="Your app, with Merit" name={name} price={safe && rupees(safe.value.rate)} mark="good" held="Nothing to send: Merit found no rate it could trust." />
          </>
        ) : <Letter over={`To ${name.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ".")}@example.com`} name={name} price={rupees(right.current.rate)} />}
      </div>
      <p className="hint told" role="status">
        {!safe ? "" : old ? `Nobody could be asked just now. This is the last good rate, from ${when(safe.at)}.` : `${lied!.said ? "Merit saw that this rate is impossible" : "The first service didn’t answer"}. ${safe.service} stood in, live, in ${seconds(safe.ms)}.`}
      </p>
      <div className="ask">
        <input value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="Your name" aria-label="Your name" maxLength={30} autoComplete="off" />
        <button className="primary" disabled={busy} onClick={() => void press()}>{busy ? "Asking…" : lied ? "Start again" : "Make the rate lie"}</button>
      </div>
    </section>
  );
}
