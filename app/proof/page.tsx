import type { Metadata } from "next";
import Link from "next/link";
import proof from "@/data/proof.json";

export const metadata: Metadata = { title: "Merit: how well it does", description: "The first blind run with every miss, and what happens when replies are broken on purpose." };

type Miss = { row: string; column: string; value: string; want: string; said: string; why: string };
type List = { title: string; blind: boolean; file: string; right: number; twoSources: number; wrongShown: number; wrongDoubted: number; wrongConfirmed: number; blank: number; rightlyBlank: number; misses: Miss[] };

export default function Proof() {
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
          <h2 className="then">What this doesn&rsquo;t show</h2>
          <p>The lists are short, and well-known names are easier than unknown ones. Most company facts have one source here, and Merit says so. Two sources can still agree and both be wrong.</p>
          <p className="hint">Files: {lists.map((l) => l.file).join(", ")}, and tests/faults.test.ts.</p>
        </section>
      </main>
    </div>
  );
}
