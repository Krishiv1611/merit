"use client";
import { useState } from "react";
import run from "@/data/agent-run.json";

const SITE = "https://merit-theta-six.vercel.app", HERE = "http://127.0.0.1:8788/mcp";
const START = `curl -sSO ${SITE}/merit.mjs\nnode merit.mjs agent`;
const AGENTS = {
  "Claude Code": { add: `claude mcp add --transport http merit ${HERE}`, out: "claude mcp remove produck" },
  Codex: { add: `codex mcp add merit --url ${HERE}`, out: "codex mcp remove produck" },
};
type Agent = keyof typeof AGENTS;

/** How to put it between an agent and Produck, and what happened when a real one used it. */
export function AskFirst() {
  const [agent, setAgent] = useState<Agent>("Claude Code");
  const [note, setNote] = useState("");
  const { add, out } = AGENTS[agent];
  const copy = async (text: string, done: string) => {
    try { await navigator.clipboard.writeText(text); setNote(done); } catch { setNote("Your browser blocked copying. Select the text instead."); }
  };
  return (
    <section className="take" id="agent">
      <h2 className="then">Your agent looks things up. You press Send.</h2>
      <p>Produck gives an agent one tool for everything, <code>execute</code>. When it asks &ldquo;may I run execute?&rdquo;, you can&rsquo;t see if that is a currency lookup or an email to a customer. Merit looks inside: <b>lookups go through, and what would send, pay, change or delete something waits for you</b>, as the message it is, with the source of every number.</p>
      <div className="segments small" role="radiogroup" aria-label="Your agent">
        {(Object.keys(AGENTS) as Agent[]).map((a) => <button key={a} role="radio" aria-checked={a === agent} onClick={() => setAgent(a)}>{a}</button>)}
      </div>
      <p className="hint">1. In a window of its own, with your Produck key in <code>PRODUCK_API_KEY</code>. The page where you decide opens by itself.</p>
      <pre><code>{START}</code></pre>
      <p className="hint">2. Once, for your agent. The second line takes the direct way to Produck out, so that nothing goes past Merit.</p>
      <pre><code>{add}{"\n"}{out}</code></pre>
      <div className="actions">
        <button className="primary" onClick={() => void copy(START, "Copied. Paste it in a window of its own.")}>Copy step 1</button>
        <button className="primary" onClick={() => void copy(`${add}\n${out}`, "Copied. If your direct connection has another name, change it in the second line.")}>Copy step 2</button>
        <a className="link" href="/merit.mjs" target="_blank" rel="noreferrer">Read the file first</a>
      </div>
      <p className="hint" role="status">{note}</p>
      <details>
        <summary>A real one: what Codex did, and what we saw</summary>
        <p>We asked Codex for today&rsquo;s rate and an email to Asha with the price. Its direct connection to Produck was off. Nothing was sent.</p>
        <article className="letter real">
          <h3 className="over">{run.card.who}</h3>
          <p className="subject">{run.card.subject}</p>
          <p className="lines">{run.card.text}</p>
          <ul className="plain">{run.card.numbers.filter((n) => /\d\d/.test(n.text.replace(/\D/g, "")) && n.text !== "2027").filter((n, i, all) => all.findIndex((m) => m.text === n.text) === i).map((n) => <li key={n.text}><b>{n.text}</b> {n.says}</li>)}</ul>
          <span className="stamp">NOT SENT</span>
        </article>
        <ol className="plain">{run.steps.map((s, i) => <li key={i}>{"says" in s ? <>&ldquo;{s.says}&rdquo;</> : <><b>{s.tool}</b> <code>{s.asked}</code></>}</li>)}</ol>
      </details>
      <details>
        <summary>What it can&rsquo;t stop</summary>
        <ul className="plain">
          <li>An agent that has your key itself, or that sends without Produck, such as from its own terminal. It guards against mistakes, not against an attacker.</li>
          <li>The Produck plugin&rsquo;s own tools for apps. They don&rsquo;t go through this address, so switch the plugin off while your agent works through Merit.</li>
          <li><b>A source isn&rsquo;t a promise.</b> It tells you who said a number, or that nobody did. Only exchange rates get a second opinion.</li>
          <li>After your yes, Merit makes one attempt. If the answer gets lost, it says that nobody knows, and doesn&rsquo;t try again.</li>
          <li>Each message waits for its own yes. You can&rsquo;t change the words, only say no and why.</li>
          <li>Others hold an agent&rsquo;s tool calls too, such as ActionProxy, Cordon, mcp-gatekeeper and PrivacyFence. They judge a whole call. Merit looks inside one.</li>
        </ul>
      </details>
    </section>
  );
}
