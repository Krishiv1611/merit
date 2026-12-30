"use client";
import { useMemo, useState } from "react";
import { pasteMessage, skillFile, SKILL_PATH } from "@/lib/export";
import type { Attempt } from "@/lib/types";

type Props = { company: string; website: string; winner: Attempt; backup?: Attempt; /** When a saved run was recorded. Left out for a live run. */ testedAt?: string };

export function TakeIt({ company, website, winner, backup, testedAt }: Props) {
  const [copied, setCopied] = useState<"no" | "yes" | "failed">("no");
  const skill = useMemo(
    () =>
      skillFile({
        company,
        website,
        winner: { id: winner.service, name: winner.name },
        backup: backup ? { id: backup.service, name: backup.name } : null,
        testedOn: (testedAt ? new Date(testedAt) : new Date()).toLocaleDateString("en-CA"),
      }),
    [company, website, winner, backup, testedAt],
  );

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(pasteMessage(skill));
      setCopied("yes");
    } catch {
      setCopied("failed");
    }
  };
  const download = () => {
    const url = URL.createObjectURL(new Blob([skill], { type: "text/markdown" }));
    const link = Object.assign(document.createElement("a"), { href: url, download: "SKILL.md" });
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <section className="take" aria-label="Copy for Claude Code">
      <h2>Use this in your own agent.</h2>
      <p>
        You get {winner.name}
        {backup ? <>, {backup.name} as backup,</> : <> (no backup)</>} and the same checks you just watched, as a Claude Code skill. It runs on your own Produck key.
      </p>
      <div className="actions">
        <button className="primary" onClick={() => void copy()}>Copy for Claude Code</button>
        <button className="plain" onClick={download}>Download SKILL.md</button>
      </div>
      <p className="note" role="status">
        {copied === "yes" && "Copied. Paste it into Claude Code and it saves the skill for you."}
        {copied === "failed" && "Your browser blocked copying. Download the file instead."}
      </p>
      <details>
        <summary>See what you get: {SKILL_PATH}</summary>
        <pre tabIndex={0}>{skill}</pre>
      </details>
    </section>
  );
}
