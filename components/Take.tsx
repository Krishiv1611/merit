"use client";
import { useState } from "react";

const SITE = "https://merit-theta-six.vercel.app";
const PROMPT = `Read ${SITE}/add-a-backup.md and follow it for the Produck calls in this project.`;
const CODE = `import { understudy, viaProduck, inFile } from "./understudy.mjs";
import { frankfurter, coingecko } from "./pairs.mjs";

const ask = viaProduck({ key: process.env.PRODUCK_API_KEY });
const rate = understudy({
  main:    frankfurter(ask),       // what your app calls today
  standIn: coingecko(ask),         // a stand-in we tested, in the same shape
  valid:   (v) => v.rate > 0,      // what can't be right is never shown
  keep:    inFile("replies.json"), // the last good reply, with its date
});

const { value, by, service, at } = await rate({ from: "USD", to: "INR" });`;

/** How another project gets an understudy: by its agent, or by hand. */
export function Take() {
  const [note, setNote] = useState("");
  const copy = async (text: string, done: string) => {
    try { await navigator.clipboard.writeText(text); setNote(done); } catch { setNote("Your browser blocked copying. Select the text instead."); }
  };
  return (
    <section className="take" id="take">
      <h2 className="then">Give your app an understudy</h2>
      <p>Two small files, nothing to install, one changed call. For reading only: never put it around something that sends, pays or deletes, because that could happen twice.</p>
      <h3>Tell your coding agent</h3>
      <pre><code>{PROMPT}</code></pre>
      <div className="actions">
        <button className="primary" onClick={() => void copy(PROMPT, "Copied. Paste it into Claude Code or Codex, in your project.")}>Copy for my agent</button>
        <a className="secondary" href="/understudy.mjs" download>understudy.mjs</a>
        <a className="secondary" href="/pairs.mjs" download>pairs.mjs</a>
      </div>
      <p className="hint" role="status">{note}</p>
      <details>
        <summary>Or do it by hand</summary>
        <pre><code>{CODE}</code></pre>
        <p className="hint">Tested stand-ins so far: exchange rates, the country of a city, web search, and speech. To see what your app does when a service breaks, there is <a href="/break.mjs" download>break.mjs</a>. Agents can ask Merit&rsquo;s MCP server, <code>{SITE}/mcp</code>, who can stand in for a route.</p>
      </details>
    </section>
  );
}
