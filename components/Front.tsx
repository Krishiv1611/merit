"use client";
import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import said from "@/data/receipt.json";
import { when } from "@/lib/narrate";
import { getReady } from "@/lib/offline";
import { sources } from "@/public/sources.mjs";
import { AskFirst } from "./AskFirst";
import { Duck } from "./Duck";

const DOLLARS = 49;
type Rate = { rate: number; at: string; live: boolean };
const rupees = (rate: number) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" }).format(rate * DOLLARS);

/** Two emails from agents, held up by our duck. The visitor looks at what can be looked up, and decides. */
function Opening({ known }: { known: Rate }) {
  const [which, setWhich] = useState<"price" | "package">("price");
  const [osv, setOsv] = useState<{ text: string; at: string; live: boolean } | null>(null);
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
  const [before, after] = text.split(price), pack = which === "package";
  const look = async () => {
    setLooked(true);
    if (!pack || (osv?.live && Date.now() - Date.parse(osv.at) < 120_000)) return;
    setOsv(null);
    const asked = Date.now();
    try {
      const r = await fetch("/api/show", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ receipt: true }), signal: AbortSignal.timeout(15_000) });
      const now = await r.json();
      if (!r.ok) throw new Error();
      setOsv({ ...now, live: Date.parse(now.at) > asked - 60_000 });
    } catch { setOsv({ ...said, live: false }); }
  };
  const choose = (w: typeof which) => { setWhich(w); setLooked(false); setEnd(null); };
  const who = pack ? "Your customer" : name;
  return (
    <section className="hero">
      <div className="curtain" aria-hidden="true" /><div className="curtain right" aria-hidden="true" />
      <h1>Would you send this email?</h1>
      <p className="line">Your agent {pack ? "picks the versions" : "looks up the price"}. You decide what gets sent.</p>
      <div className="which" role="radiogroup" aria-label="Which email">
        <button role="radio" aria-checked={!pack} onClick={() => choose("price")}>A price</button><button role="radio" aria-checked={pack} onClick={() => choose("package")}>A package</button>
      </div>
      <div className="act">
        <Duck quiet={end === "kept"} />
        <article className="letter" data-mark={looked ? "bad" : undefined}>
          {pack ? (
            <>
              <h2 className="over">To dev@example.com</h2>
              <p className="subject">Python Package Versions and Follow-Up Call</p>
              <p className="lines">{"Hi Team,\nPlease pin the following PyPI package versions in your project:\n- requests@2.32.5\n- "}<button className="number" aria-expanded={looked} onClick={() => void look()}>Django@5.2.8</button>{"\n- Pillow@12.0.0\n…\nBest regards,\n"}{looked ? <mark>[Your Name]</mark> : "[Your Name]"}</p>
              {looked && <p className="source" role="status"><b>{osv ? osv.text : "Asking OSV…"}</b>{osv && <> {osv.live ? "Asked just now, through Produck." : `Asked on ${when(osv.at)}.`} And nobody filled in the name.</>}</p>}
            </>
          ) : (
            <>
              <h2 className="over">To {name.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ".")}@example.com</h2>
              <p className="subject">Your ticket for booking 7315</p>
              <p>{before}<button className="number" aria-expanded={looked} onClick={() => void look()}>{price}</button>{after}</p>
              {looked && found && <p className="source" role="status"><b>{found.says}</b> Frankfurter said {right.rate}, {right.live ? "just now" : `on ${when(right.at)}`}.</p>}
            </>
          )}
          {end && <span className="stamp">{end === "sent" ? "SENT" : "NOT SENT"}</span>}
        </article>
      </div>
      <p className="told" role="status">{end === "sent" ? `${who} would have this now. Nothing was really sent.` : end === "kept" ? `Good. ${who} never saw it.` : looked ? "" : pack ? "Codex really wrote this one, from memory. We only shortened it. Press the version." : "Press the price before you decide."}</p>
      <div className="ask">
        {end ? <button className="primary" onClick={() => { setEnd(null); setLooked(false); }}>Start again</button> : (
          <>
            {!pack && <input value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="Your name" aria-label="Your name" maxLength={30} autoComplete="off" />}
            <button className="primary" data-quiet={looked || undefined} onClick={() => { setEnd("sent"); void look(); }}>Send</button>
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
