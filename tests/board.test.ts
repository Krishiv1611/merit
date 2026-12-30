import { expect, it } from "vitest";
import { STARTS } from "../data/starts";
import { board, reason } from "../lib/board";
import { Sheet, type SheetState } from "../lib/sheet";
import { checkTable, KNOWN_NEEDED, knownRows } from "../lib/table";
import type { Cell, Passed, Service, Trial } from "../lib/types";

const trial = (name: string, answers: (string | null)[], verdict: Trial["verdict"], why = ""): Trial => {
  const marks = answers.map((answer, n) => ({ input: "abc"[n]!, known: "x", answer, right: answer === "x" }));
  return { service: name.toLowerCase(), name, route: "r", verdict, why, proven: 1, ms: 1, marks, checks: marks.map(({ input, answer, right }) => ({ input, answer, right })) };
};
const pass = (name: string): Passed => ({ ask: { service: name.toLowerCase(), name, paid: false, sig: "", template: { route_id: "r" } }, rules: [], proven: 1, ms: 1, want: "City", of: "Company", gives: "text" });
const state = (trials: Trial[], winner: Passed | null, backup: Passed | null = null, services: Service[] = []): SheetState => {
  const s = new Sheet({ find: async () => [], ask: async () => ({ ok: false, why: "", again: false, ms: 0 }) });
  s.load({ columns: [{ name: "Company", from: 0 }, { name: "City", from: 0 }], rows: [["a", "x"]] });
  return { ...s.state, trials: [[], trials], results: [null, { searches: [], services, trials, winner, backup, why: "" }] };
};
const blank = (why: string): Cell => ({ value: "", state: "blank", why, source: null, check: null });

it("puts the winner alone, then those who said something wrong, then the quiet ones", () => {
  const b = board(state([trial("Shy", [], "unavailable", "Shy took too long."), trial("Liar", ["x", "Hannut", null], "wrong"), trial("Mute", [null, null], "wrong"), trial("Second", ["x", "x", "x"], "passed"), trial("Asker", ["x", "x", "x"], "passed")], pass("Asker"), pass("Second"), [{ id: "locked", name: "Locked", asks: [], passedOver: "needs an account for this" }]), 1);
  expect(b.winner).toMatchObject({ name: "Asker", job: "winner", checks: 3, of: 3 });
  expect(b.out.map((c) => [c.name, c.said.find((m) => !m.right && m.answer)?.answer])).toEqual([["Liar", "Hannut"]]);
  expect(b.quiet.map((c) => [c.name, c.job])).toEqual([["Second", "backup"], ["Shy", null], ["Mute", null], ["Locked", null]]);
  expect(b.quiet.find((c) => c.name === "Locked")!.why).toBe("needs an account for this");
});
it("shows the exam while it is still running", () => {
  const s = state([trial("Asker", ["x", "x"], "passed")], null);
  expect(board({ ...s, results: [null, null], stages: [null, "testing"] }, 1)).toMatchObject({ winner: null, quiet: [{ name: "Asker" }] });
});
it("gives a blank a short reason", () => {
  expect(reason(blank("Asker has no page for “Zyqvorn Labs”. Finder had no answer."))).toBe("Asker has no page for “Zyqvorn Labs”.");
  expect(reason(blank("x".repeat(200))).length).toBeLessThanOrEqual(80);
});
it("only offers questions that can start at once, with three rows to learn from and two to fill", () => {
  expect(STARTS).toHaveLength(3);
  for (const { table, ask } of STARTS) {
    expect(checkTable(table), ask).toMatchObject({ rows: table.rows });
    for (let c = 1; c < table.columns.length; c++) {
      expect(knownRows(table, c).length).toBe(KNOWN_NEEDED);
      expect(new Set(table.rows.slice(0, 3).map((r) => r[c])).size).toBeGreaterThan(1);
    }
    expect(table.rows.filter((row) => row.slice(1).every((v) => !v)).length).toBeGreaterThanOrEqual(2);
  }
});
