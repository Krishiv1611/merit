import type { SheetState } from "@/lib/sheet";
import { strip, type Chip } from "@/lib/strip";
import type { Open } from "./App";

const JOB = { winner: "has the job", backup: "is the backup" } as const;
const said = (chip: Chip) => (chip.of ? `${chip.right} of ${chip.of} right${chip.job ? `, ${JOB[chip.job]}` : chip.verdict === "wrong" ? ", out" : ""}` : "didn't answer");

/** Who tried for each column, and how they did on the rows the user knows. */
export function ExamStrip({ state, onOpen }: { state: SheetState; onOpen: (o: Open) => void }) {
  const columns = strip(state).filter((s) => s.busy || s.chips.length);
  if (!columns.length) return null;
  return (
    <section className="exam" aria-label="Services tested on your rows">
      <p className="hint">Services found through Produck, tested on the rows you know</p>
      <ul>
        {columns.map(({ column, c, busy, chips }) => (
          <li key={c}>
            <button onClick={() => onOpen({ kind: "column", c })}>
              <span className="what">{column}</span>
              <span className="chips">
                {chips.map((chip) => (
                  <span className="chip" key={chip.name} data-job={chip.job ?? chip.verdict}>
                    <b>{chip.name}</b> <span aria-hidden>{chip.of ? `${chip.right}/${chip.of}` : "no reply"}</span>
                    <span className="sr">{said(chip)}</span>
                  </span>
                ))}
                {busy && <span className="chip" data-job="busy">{chips.length ? "Testing more…" : state.stages[c] === "finding" ? "Searching Produck…" : "Testing…"}</span>}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
