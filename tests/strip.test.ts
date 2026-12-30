import { expect, it } from "vitest";
import { STARTS } from "../data/starts";
import { Sheet, type SheetState } from "../lib/sheet";
import { reason, strip } from "../lib/strip";
import { checkTable, KNOWN_NEEDED, knownRows } from "../lib/table";
import type { Cell, Passed, Trial } from "../lib/types";

const trial = (name: string, right: number, verdict: Trial["verdict"]): Trial => ({ service: name.toLowerCase(), name, route: "r", verdict, why: "", proven: 1, ms: 1, checks: [], marks: ["a", "b", "c"].map((input, n) => ({ input, known: "x", answer: n < right ? "x" : "y", right: n < right })) });
const pass = (name: string): Passed => ({ ask: { service: name.toLowerCase(), name, paid: false, sig: "", template: { route_id: "r" } }, rules: [], proven: 1, ms: 1, want: "x", of: "y", gives: "text" });
const state = (trials: Trial[], winner: Passed | null, backup: Passed | null = null): SheetState => {
  const s = new Sheet({ find: async () => [], ask: async () => ({ ok: false, why: "", again: false, ms: 0 }) });
  s.load({ columns: [{ name: "Company", from: 0 }, { name: "City", from: 0 }], rows: [["a", "x"]] });
  return { ...s.state, trials: [[], trials], results: [null, { searches: [], services: [], trials, winner, backup, why: "" }] };
};
const blank = (why: string): Cell => ({ value: "", state: "blank", why, source: null, check: null });

it("counts what each service got right, winner and backup first", () => {
  const [city] = strip(state([trial("Finder", 1, "wrong"), trial("Second", 3, "passed"), trial("Asker", 3, "passed")], pass("Asker"), pass("Second")));
  expect(city).toMatchObject({ column: "City", c: 1, busy: false });
  expect(city!.chips).toEqual([
    { name: "Asker", right: 3, of: 3, verdict: "passed", job: "winner" },
    { name: "Second", right: 3, of: 3, verdict: "passed", job: "backup" },
    { name: "Finder", right: 1, of: 3, verdict: "wrong", job: null },
  ]);
});
it("shows an exam while it is still running", () => {
  const s = state([trial("Asker", 3, "passed")], null);
  expect(strip({ ...s, results: [null, null], stages: [null, "testing"] })[0]).toMatchObject({ busy: true, chips: [{ name: "Asker", job: null }] });
});
it("gives a blank a short reason", () => {
  expect(reason(blank("Asker found no page that mentions “Zyqvorn Labs”. Finder had no answer."))).toBe("Asker found no page that mentions “Zyqvorn Labs”.");
  expect(reason(blank("x".repeat(200))).length).toBeLessThanOrEqual(80);
});
it("only offers lists that can start at once", () => {
  for (const { table, name } of STARTS) {
    expect(checkTable(table), name).toMatchObject({ rows: table.rows });
    for (let c = 1; c < table.columns.length; c++) expect(knownRows(table, c).length).toBeGreaterThanOrEqual(KNOWN_NEEDED);
    expect(table.rows.some((row) => row.slice(1).every((v) => !v))).toBe(true);
  }
});
