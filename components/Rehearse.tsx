"use client";
import { useState } from "react";
import rehearsal from "@/data/rehearsal.json";

const SITE = "https://merit-theta-six.vercel.app";
const GET = `curl -sSO ${SITE}/merit.mjs`;
const REHEARSE = "node merit.mjs rehearse -- npm start";
const PROMPT = `Read ${SITE}/add-a-backup.md and follow it for this project.`;

/** The command that does the same with somebody's own app, and what it really printed for ours. */
export function Rehearse() {
  const [note, setNote] = useState("");
  const copy = async (text: string, done: string) => {
    try { await navigator.clipboard.writeText(text); setNote(done); } catch { setNote("Your browser blocked copying. Select the text instead."); }
  };
  return (
    <section className="take" id="rehearse">
      <h2 className="then">You have an app? Rehearse it</h2>
      <p>It opens a page with a switch for every service your app uses: <b>Works, Down, Lies</b>. Use your app, and read the exact email it would have sent. Nothing that it sends through Produck is delivered. Your key goes to Produck only, never to us.</p>
      <pre><code>{GET}{"\n"}{REHEARSE}</code></pre>
      <div className="actions">
        <button className="primary" onClick={() => void copy(`${GET}\n${REHEARSE}`, "Copied. Change the end to the command that starts your app.")}>Copy the command</button>
        <button className="secondary" onClick={() => void copy(PROMPT, "Copied. Paste it into Claude Code or Codex, in your project or an empty folder.")}>Copy for my agent</button>
        <a className="link" href="/merit.mjs" target="_blank" rel="noreferrer">Read the file first</a>
      </div>
      <p className="hint" role="status">{note}</p>
      <details>
        <summary>What the quick check printed for our ticket app, in {rehearsal.seconds} seconds</summary>
        <pre><code>{rehearsal.said}</code></pre>
      </details>
      <details>
        <summary>What it catches, and what it can&rsquo;t</summary>
        <ul className="plain">
          <li><b>Every Produck call,</b> in any language. What reads goes through. What sends, pays or changes something is held.</li>
          <li><b>In a Node program,</b> also what it sends by itself: Resend, mail servers and web requests that aren&rsquo;t plain reads. The page says if it is watching.</li>
          <li><b>Not caught:</b> databases, files, and what a Python or Go program sends without Produck.</li>
          <li><b>Lies</b> are for exchange rates only. That is the one answer where we can tell a wrong one from a right one.</li>
          <li><b>A web page that asks Produck from the browser</b> isn&rsquo;t covered. Your server&rsquo;s calls are.</li>
        </ul>
      </details>
    </section>
  );
}
