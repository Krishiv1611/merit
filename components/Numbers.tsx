import Link from "next/link";
import pilot from "@/workflows/scripts/pilot.json";
import first from "@/workflows/scripts/results.json";
import second from "@/workflows/scripts/results-2.json";

/** What we measured, in two rounds, by rules that were written down before each. */
export function Numbers() {
  const rounds = [first, second], of = first.without.of + second.without.of;
  const all = (side: "without" | "with") => rounds.reduce((n, r) => n + r[side].rightInAllFailures, 0);
  const wrong = (side: "without" | "with") => rounds.reduce((n, r) => n + r.rows.filter((row) => Object.values(row[side]).some((x) => x.result === "wrong")).length, 0);
  return (
    <section className="take" id="numbers">
      <h2 className="then">When the exchange rate breaks</h2>
      <p>Codex and Gemini wrote {of} scripts that email a price every night. We broke the rate in three ways. How many sent the right price each time?</p>
      <div className="score">
        <div data-end="bad"><p className="over">Alone</p><b>{all("without")} of {of}</b><p>{wrong("without")} emailed a price a hundred times too low.</p></div>
        <div data-end="good"><p className="over">With Merit, every send approved by a machine</p><b>{all("with")} of {of}</b><p>{wrong("with") || "None"} emailed a wrong price.</p></div>
      </div>
      <p className="hint">And with nothing broken: {second.without.rightWhenWell} of {second.without.of} alone, {second.with.rightWhenWell} of {second.with.of} with Merit, in the second round. In the first it was {first.without.rightWhenWell} on both sides, and we changed Merit. <Link href="/proof#scripts" prefetch={false}>Both rounds, and every script</Link></p>
      <details>
        <summary>And an agent that is watching? It doubted, and emailed the customer anyway</summary>
        <p>We gave Codex a wrong rate three times. It noticed each time, and sent its doubts to the customer each time. Once the amount was wrong as well:</p>
        <p className="quote">{pilot.runs[1]!.email}</p>
      </details>
    </section>
  );
}
