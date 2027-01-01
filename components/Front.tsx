"use client";
import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { when } from "@/lib/narrate";
import { getReady } from "@/lib/offline";
import { sources } from "@/public/sources.mjs";
import { AskFirst } from "./AskFirst";
import { Duck } from "./Duck";

const DOLLARS = 49;
type Rate = { rate: number; at: string; live: boolean };
const rupees = (rate: number) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" }).format(rate * DOLLARS);

/** An agent's email with one wrong number, held up by our duck. The visitor sees where the number comes from, and decides. */
function Opening({ known }: { known: Rate }) {
  const [right, setRight] = useState(known);
  const [typed, setTyped] = useState("");
  const [looked, setLooked] = useState(false);
  const [end, setEnd] = useState<"sent" | "kept" | null>(null);
  useEffect(() => {
    // Today's rate. Without it, the page keeps the one it came with, and its date.
    void fetch("/api/show", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ city: "Mumbai", pulled: [] }), signal: AbortSignal.timeout(25_000) })
      .then((r) => (r.ok ? r.json() : null)).then((s) => { if (s?.rate?.by === "main") setRight({ rate: s.rate.value.rate, at: s.rate.at, live: true }); }).catch(() => {});
  }, []);
  const name = typed.trim() || "Asha", price = rupees(right.rate / 100), at = Date.parse(right.at);
  const text = `Hi ${name}, your $${DOLLARS} ticket costs ${price}. Please pay by Friday. See you there!`;
  // The same check that merit.mjs makes on a person's own computer.
  const found = sources(text, { rates: [{ from: "USD", to: "INR", rate: right.rate, by: "Frankfurter", at }], literals: [DOLLARS], now: at }).find((n) => n.kind === "moved");
  const [before, after] = text.split(price);
  return (
    <section className="hero">
      <div className="curtain" aria-hidden="true" /><div className="curtain right" aria-hidden="true" />
      <h1>Would you send this email?</h1>
      <p className="line">Your agent looks up the price. You decide what gets sent.</p>
      <div className="act">
        <Duck quiet={end === "kept"} />
        <article className="letter" data-mark={looked ? "bad" : undefined}>
          <h2 className="over">To {name.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ".")}@example.com</h2>
          <p className="subject">Your ticket for booking 7315</p>
          <p>{before}<button className="number" aria-expanded={looked} onClick={() => setLooked(true)}>{price}</button>{after}</p>
          {looked && found && <p className="source" role="status"><b>{found.says}</b> Frankfurter said {right.rate}, {right.live ? "just now" : `on ${when(right.at)}`}.</p>}
          {end && <span className="stamp">{end === "sent" ? "SENT" : "NOT SENT"}</span>}
        </article>
      </div>
      <p className="told" role="status">{end === "sent" ? `${name} would have this now. Nothing was really sent.` : end === "kept" ? `Good. ${name} never saw it.` : looked ? "" : "Press the price before you decide."}</p>
      <div className="ask">
        {end ? <button className="primary" onClick={() => { setEnd(null); setLooked(false); }}>Start again</button> : (
          <>
            <input value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="Your name" aria-label="Your name" maxLength={30} autoComplete="off" />
            <button className="primary" data-quiet={looked || undefined} onClick={() => { setEnd("sent"); setLooked(true); }}>Send</button>
            <button className="primary" data-quiet={!looked || undefined} onClick={() => setEnd("kept")}>Don&rsquo;t send</button>
          </>
        )}
      </div>
    </section>
  );
}

export function Front({ known, children }: { known: Rate; children: ReactNode }) {
  useEffect(() => {
    // Links from before this page was split.
    const moved = () => { if (["#rehearse", "#take", "#lie", "#stage"].includes(location.hash)) location.replace(`/rehearse${location.hash}`); };
    moved(); window.addEventListener("hashchange", moved);
    const wait = window.setTimeout(() => void getReady("/"), 2500);
    return () => { clearTimeout(wait); window.removeEventListener("hashchange", moved); };
  }, []);
  return (
    <div className="app">
      <header className="bar">
        <Link className="brand" href="/">Merit</Link>
        <nav aria-label="Pages"><a href="#agent">Put it on</a><Link href="/rehearse" prefetch={false}>Your app</Link><Link href="/proof" prefetch={false}>Proof</Link></nav>
      </header>
      <main className="theatre front">
        <Opening known={known} />
        {children}
        <AskFirst />
        <footer className="foot"><p className="hint">Built for the Produck Quackathon, on <a href="https://agentic.tryproduck.com">Produck</a>&rsquo;s <code>search</code> and <code>execute</code>.</p></footer>
      </main>
    </div>
  );
}
