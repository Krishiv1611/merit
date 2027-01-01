"use client";
import { useRef, useState } from "react";
import saved from "@/data/show.json";
import { seconds, when } from "@/lib/narrate";
import { inBrowser } from "@/lib/offline";
import { DOLLARS, lie, type Kept, type Lie, type Show } from "@/lib/show";
import { sources } from "@/public/sources.mjs";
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

/** Frankfurter's newest rate. The stage below asks for it as soon as the page is open, so nobody has to ask twice. */
function useRate(rate: Show["rate"]) {
  const known = useRef({ rate: (shipped[KEY]!.value as { rate: number }).rate, at: shipped[KEY]!.at, live: false });
  if (rate && "by" in rate && rate.by !== "understudy" && rate.value.to === "INR") known.current = { rate: rate.value.rate, at: rate.at, live: rate.by === "main" };
  return known.current;
}

/** An agent's email with one wrong number. The visitor looks at where it comes from, and decides. */
export function Opening({ rate }: { rate: Show["rate"] }) {
  const [typed, setTyped] = useState("");
  const [looked, setLooked] = useState(false);
  const [end, setEnd] = useState<"sent" | "kept" | null>(null);
  const right = useRate(rate), name = typed.trim() || "Asha", price = rupees(right.rate / 100);
  const text = `Hi ${name}, your $${DOLLARS} ticket costs ${price}. Please pay by Friday. See you there!`;
  // The same check that merit.mjs makes on a person's own computer.
  const found = sources(text, { rates: [{ from: "USD", to: "INR", rate: right.rate, by: "Frankfurter", at: Date.parse(right.at) }], literals: [DOLLARS], now: Date.parse(right.at) }).find((n) => n.kind === "moved");
  const [before, after] = text.split(price);
  return (
    <section className="opening">
      <div className="intro">
        <h1>Would you send this email?</h1>
        <p>Your agent wrote it. Press the price before you decide.</p>
      </div>
      <div className="letters">
        <article className="letter" data-mark={looked ? "bad" : undefined}>
          <h2 className="over">To {name.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ".")}@example.com</h2>
          <p className="subject">Your ticket for booking 7315</p>
          <p>{before}<button className="number" aria-expanded={looked} onClick={() => setLooked(true)}>{price}</button>{after}</p>
          {looked && found && <p className="source" role="status"><b>{found.says}</b><br />Frankfurter said {right.rate}, {right.live ? "just now" : `on ${when(right.at)}`}.</p>}
          {end && <span className="stamp">{end === "sent" ? "SENT" : "NOT SENT"}</span>}
        </article>
      </div>
      <p className="told" role="status">{end === "sent" ? `${name} would have this now. Nothing was really sent.` : end === "kept" ? `Good. ${name} never saw it.` : ""}</p>
      <div className="ask">
        {end ? <button className="primary" onClick={() => { setEnd(null); setLooked(false); }}>Start again</button> : (
          <>
            <input value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="Your name" aria-label="Your name" maxLength={30} autoComplete="off" />
            <button className={looked ? "secondary" : "primary"} onClick={() => { setEnd("sent"); setLooked(true); }}>Send</button>
            <button className={looked ? "primary" : "secondary"} onClick={() => setEnd("kept")}>Don&rsquo;t send</button>
          </>
        )}
      </div>
    </section>
  );
}

/** The other way to a wrong email: the agent is right, and the service lies. */
export function Lying({ rate }: { rate: Show["rate"] }) {
  const [lied, setLied] = useState<Lie | null>(null);
  const [busy, setBusy] = useState(false);
  const right = useRate(rate), name = "Asha";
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
    <section className="take" id="lie">
      <h2 className="then">And when the service is wrong?</h2>
      <p>{lied?.said ? <>The service still said <b>200 OK</b>. We only moved the decimal point.</> : lied ? <>One decimal point in the wrong place, and a service still says <b>200 OK</b>.</> : "Then your agent, or your app, does everything right and still sends the wrong price. So Merit asks a second service for every exchange rate."}</p>
      <div className="letters" data-two={lied ? "" : undefined}>
        {lied ? (
          <>
            <Letter over="Without Merit" name={name} price={rupees(lied.said ?? right.rate / 100)} mark="bad" />
            <Letter over="With Merit" name={name} price={safe && rupees(safe.value.rate)} mark="good" held="Nothing to send: Merit found no rate it could trust." />
          </>
        ) : <Letter over="To asha@example.com" name={name} price={rupees(right.rate)} />}
      </div>
      <p className="hint told" role="status">
        {!safe ? "" : old ? `Nobody could be asked just now. This is the last good rate, from ${when(safe.at)}.` : `${lied!.said ? "Merit saw that this rate is impossible" : "The first service didn’t answer"}. ${safe.service} stood in, live, in ${seconds(safe.ms)}.`}
      </p>
      <div className="ask"><button className="primary" disabled={busy} onClick={() => void press()}>{busy ? "Asking…" : lied ? "Start again" : "Make the rate lie"}</button></div>
    </section>
  );
}
