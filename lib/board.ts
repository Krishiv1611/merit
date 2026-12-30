/** What the screen says about one question: who won, who got it wrong and how, and who stayed quiet. */
import type { SheetState } from "./sheet";
import type { Cell, Trial } from "./types";

export type Card = { name: string; job: "winner" | "backup" | null; checks: number; of: number; said: { input: string; known: string; answer: string | null; right: boolean }[]; why: string };
export type Board = { winner: Card | null; out: Card[]; quiet: Card[] };

export function board({ results, trials }: SheetState, c: number): Board {
  const result = results[c];
  const card = (t: Trial): Card => ({
    name: t.name,
    job: t.service === result?.winner?.ask.service ? "winner" : t.service === result?.backup?.ask.service ? "backup" : null,
    checks: t.checks.filter((k) => k.right).length,
    of: t.checks.length,
    said: t.marks,
    why: t.why || (t.verdict === "passed" ? "Got your answers right too." : ""),
  });
  const cards = trials[c]!.map(card);
  const wrong = (x: Card) => !x.job && x.said.some((m) => !m.right && m.answer !== null);
  const passedOver = (result?.services ?? []).filter((s) => !s.asks.length).map((s): Card => ({ name: s.name, job: null, checks: 0, of: 0, said: [], why: s.passedOver ?? "couldn't be asked" }));
  const rest = cards.filter((x) => x.job !== "winner" && !wrong(x));
  return {
    winner: cards.find((x) => x.job === "winner") ?? null,
    // The one that came closest is the most telling.
    out: cards.filter(wrong).sort((a, b) => b.said.filter((m) => m.right).length - a.said.filter((m) => m.right).length),
    quiet: [...rest.filter((x) => x.job), ...rest.filter((x) => !x.job), ...passedOver],
  };
}

const MOST = 80;
/** The first sentence of why a cell is blank or in doubt. The rest is in its panel. */
export function reason({ why }: Cell): string {
  const first = why.split(/(?<=[.!?])\s/)[0]!;
  return first.length > MOST ? `${first.slice(0, MOST - 1).trimEnd()}…` : first;
}
