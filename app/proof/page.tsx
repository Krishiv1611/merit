import type { Metadata } from "next";
import Link from "next/link";
import proof from "@/data/proof.json";

export const metadata: Metadata = { title: "Merit: how well it does", description: "The first blind run with every miss, what happens when replies are broken on purpose, and all 12 runs of our workflow test." };

type Miss = { row: string; column: string; value: string; want: string; said: string; why: string };
type List = { title: string; blind: boolean; file: string; right: number; twoSources: number; wrongShown: number; wrongDoubted: number; wrongConfirmed: number; blank: number; rightlyBlank: number; misses: Miss[] };

type Run = { arm: string; round: number; repo: string; pass: boolean; found: number; foundByHand: number; planted: number; falseAlarms: number; turns: number; seconds: number };

export default function Proof() {
  const { cold, workflow, runs, model, file } = proof.lift;
  const lists = proof.lists as unknown as List[];
  return (
    <div className="app">
      <header className="bar"><Link className="brand" href="/">Merit</Link></header>
      <main className="proof">
        <div className="intro">
          <h1>How well it does</h1>
          <p>Free services only. Every miss is on this page.</p>
        </div>
        <section>
          <h2 className="then">Rows Merit had never seen</h2>
          <p className="hint">The blind lists were written by two AI models that never saw Merit. Rows were kept only where both gave the same answer, and saved before the first run. This is that first run.</p>
          <div className="sheet"><div className="scroll"><table>
            <thead><tr>{["List", "Right", "Wrong, one source", "Wrong, in doubt", "Wrong, two sources", "Not found", "Made up, left blank"].map((h) => <th key={h} scope="col"><span className="head"><span className="name">{h}</span></span></th>)}</tr></thead>
            <tbody>{lists.map((l) => (
              <tr key={l.title}><td><span className="cell">{l.title}{!l.blind && <span className="because">Not blind: used while building</span>}</span></td>{[l.right, l.wrongShown, l.wrongDoubted, l.wrongConfirmed, l.blank, l.rightlyBlank].map((n, i) => <td key={i}><span className="cell">{n}</span></td>)}</tr>
            ))}</tbody>
          </table></div></div>
        </section>
        <section>
          <h2 className="then">Every miss</h2>
          <ul className="misses">
            {lists.flatMap((l) => l.misses.map((m) => (
              <li key={`${l.title}${m.row}${m.column}`}><b>{m.row}</b>, {m.column.toLowerCase()}: {m.value ? <>said {m.value}, </> : "nothing found, "}the list says {m.want}. <span className="hint">{m.said}. {m.why}</span></li>
            )))}
          </ul>
        </section>
        <section>
          <h2 className="then">When replies are broken on purpose</h2>
          <p>We broke {proof.faults.broken} replies, one at a time: lost, rate limited, missing, server error, empty, cut off, an error page, and an answer about something else. <b>{proof.faults.wrongConfirmed} wrong answers</b> ended up with two sources. The first time we ran this it was 1, and we fixed the cause.</p>
        </section>
        <section>
          <h2 className="then">Does our workflow help an agent?</h2>
          <p>We gave {model} the same job {runs.length} times: check whether a small repository is ready to submit. Half the runs had our <b>ready to submit</b> workflow and half had nothing. <b>It saved no time:</b> the middle run took {cold.seconds} seconds and {cold.turns} turns without it, {workflow.seconds} seconds and {workflow.turns} turns with it.</p>
          <p>Our automatic grader passed {cold.passed} of {cold.runs} without it and {workflow.passed} of {workflow.runs} with it. Read by hand, the runs without it found {cold.foundByHand} of {cold.planted} planted problems, and the runs with it found {workflow.foundByHand} of {workflow.planted}. The difference is one problem, a missing example settings file, in both rounds.</p>
          <div className="sheet"><div className="scroll"><table>
            <thead><tr>{["Repository", "Workflow", "Round", "Grader", "Found, by grader", "Found, by hand", "False alarms, by grader", "Turns", "Seconds"].map((h) => <th key={h} scope="col"><span className="head"><span className="name">{h}</span></span></th>)}</tr></thead>
            <tbody>{(runs as Run[]).map((r) => (
              <tr key={`${r.repo}${r.arm}${r.round}`}>{[r.repo, r.arm === "cold" ? "No" : "Yes", r.round, r.pass ? "Pass" : "Fail", `${r.found} of ${r.planted}`, `${r.foundByHand} of ${r.planted}`, r.falseAlarms, r.turns, r.seconds].map((v, i) => <td key={i}><span className="cell">{v}</span></td>)}</tr>
            ))}</tbody>
          </table></div></div>
          <p className="hint">This test had faults, and they are ours. The licence we put in two of the repositories was cut off, so gamma, meant to be clean, wasn&rsquo;t, and every run was right to say so. The grader matches words, so it raised false alarms and missed a failing test described another way. We changed neither after seeing the results. The reading by hand was done afterwards by the AI agent that wrote the workflow. Twelve runs are too few to prove a difference. These runs used the workflow file, not a replay in Produck. Every full answer is in {file}.</p>
        </section>
        <section>
          <h2 className="then">What this doesn&rsquo;t show</h2>
          <p>The lists are short, and well-known names are easier than unknown ones. Most company facts have one source here, and Merit says so. Two sources can still agree and both be wrong.</p>
          <p className="hint">Files: {lists.map((l) => l.file).join(", ")}, and tests/faults.test.ts.</p>
        </section>
      </main>
    </div>
  );
}
