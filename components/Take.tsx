"use client";
import { useState } from "react";
import tries from "@/data/try.json";

const SITE = "https://merit-theta-six.vercel.app";
const GET = `curl -sSO ${SITE}/merit.mjs`;
const TRY = "node merit.mjs try -- node app.mjs";
const PROMPT = `Read ${SITE}/add-a-backup.md and follow it for this project.`;
const LANGUAGES = ["JavaScript", "Python"] as const;
/** The two endings of one failure, as merit.mjs really printed them. */
const endings = (said: string) => {
  const [, title, before, after] = /\n(Frankfurter is down)\n {2}as it is {4}(.*)\n {2}with Merit {2}(.*)/.exec(said)!;
  return { title: title!, before: before!.replace(/^BREAKS\s+stopped with: /, ""), after: after!.replace(/^GOES ON\s+/, "") };
};

/** The one command: somebody's own app, without and with an understudy. */
export function Take() {
  const [note, setNote] = useState("");
  const [language, setLanguage] = useState<(typeof LANGUAGES)[number]>("JavaScript");
  const { command, seconds, said } = tries[language];
  const { title, before, after } = endings(said);
  const copy = async (text: string, done: string) => {
    try { await navigator.clipboard.writeText(text); setNote(done); } catch { setNote("Your browser blocked copying. Select the text instead."); }
  };
  return (
    <section className="take" id="take">
      <h2 className="then">Now pull a plug in your own app</h2>
      <p>One file. Nothing in your project changes, and your key goes to Produck only, never to us. It runs your app with each service down, without and with an understudy, and stops every Produck call that could send or pay.</p>
      <pre><code>{GET}{"\n"}{TRY}</code></pre>
      <div className="actions">
        <button className="primary" onClick={() => void copy(`${GET}\n${TRY}`, "Copied. Change the end to the command that runs your app.")}>Copy the command</button>
        <button className="secondary" onClick={() => void copy(PROMPT, "Copied. Paste it into Claude Code or Codex, in your project or an empty folder.")}>Copy for my agent</button>
        <a className="link" href="/merit.mjs" target="_blank" rel="noreferrer">Read the file first</a>
      </div>
      <p className="hint" role="status">{note}</p>

      <div className="segments small" role="radiogroup" aria-label="Language">
        {LANGUAGES.map((l) => <button key={l} role="radio" aria-checked={l === language} onClick={() => setLanguage(l)}>{l}</button>)}
      </div>
      <p className="hint">What it printed for a small program that we didn&rsquo;t change, <code>{command}</code>. {title}:</p>
      <div className="endings">
        <div data-end="bad"><p className="over">As it is</p><p className="who">It breaks</p><code>{before}</code></div>
        <div data-end="good"><p className="over">With Merit</p><p className="who">It goes on</p><code>{after}</code></div>
      </div>
      <details><summary>Everything it printed, in {seconds} seconds</summary><pre><code>{said}</code></pre></details>
      <details>
        <summary>What it can stand in for, and what it can&rsquo;t</summary>
        <ul className="plain">
          <li><b>Tested:</b> exchange rates (Frankfurter), the country of a city (Open-Meteo Geocoding), web search (Exa, Tavily, Firecrawl) and reading a web page (Firecrawl, Tavily, Exa). The last two cost about half a credit a call, and only happen with <code>--paid</code>.</li>
          <li><b>Not good enough:</b> Exa may be replaced, but never stands in. It sends no text with a search, and missed 2 of 12 pages.</li>
          <li><b>Nobody can:</b> OSV, which knows the holes in a package. An empty reply from a broken lookup looks like &ldquo;safe&rdquo;, so your app gets to see the failure.</li>
          <li><b>Everything else</b> passes through untouched, once. Searches with options we haven&rsquo;t tested do too.</li>
          <li><b>Hosted apps</b> in JavaScript take <a href="/understudy.mjs" target="_blank" rel="noreferrer">understudy.mjs</a> and <a href="/pairs.mjs" target="_blank" rel="noreferrer">pairs.mjs</a> into their code. Those also keep the last good reply, for when Produck itself is down.</li>
          <li><b>Agents</b> can ask who stands in for a route: <code>{SITE}/mcp</code>, tool <code>understudy_for</code>, no key.</li>
        </ul>
      </details>
    </section>
  );
}
