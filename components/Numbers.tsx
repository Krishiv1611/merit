import Link from "next/link";
import pilot from "@/workflows/scripts/pilot.json";
import results from "@/workflows/scripts/results.json";

/** What we measured, by rules that were written down first. */
export function Numbers() {
  const { without, with: merit, rows } = results;
  const wrong = (side: "without" | "with") => rows.filter((r) => Object.values(r[side]).some((x) => x.result === "wrong")).length;
  return (
    <section className="take" id="numbers">
      <h2 className="then">When the exchange rate breaks</h2>
      <p>Codex and Gemini wrote {without.of} scripts that email a price every night. We broke the rate in three ways. How many sent the right price each time?</p>
      <div className="score">
        <div data-end="bad"><p className="over">Alone</p><b>{without.rightInAllFailures} of {without.of}</b><p>{wrong("without")} emailed a price a hundred times too low.</p></div>
        <div data-end="good"><p className="over">With Merit, every send approved by a machine</p><b>{merit.rightInAllFailures} of {merit.of}</b><p>{wrong("with") || "None"} emailed a wrong price.</p></div>
      </div>
      <p className="hint">With nothing broken: {without.rightWhenWell} of {without.of} alone, {merit.rightWhenWell} of {merit.of} with Merit. <Link href="/proof#scripts" prefetch={false}>Why, and every script</Link></p>
      <details>
        <summary>And an agent that is watching? It doubted, and emailed the customer anyway</summary>
        <p>We gave Codex a wrong rate three times. It noticed each time, and sent its doubts to the customer each time. Once the amount was wrong as well:</p>
        <p className="quote">{pilot.runs[1]!.email}</p>
      </details>
    </section>
  );
}
