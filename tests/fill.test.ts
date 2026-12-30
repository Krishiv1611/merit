import { expect, it } from "vitest";
import { fillTable } from "../lib/fill";
import { understand } from "../lib/reply";
import { Stopped } from "../lib/stopped";
import type { Table } from "../lib/table";
import type { Ports } from "../lib/types";

const COUNTRY: Record<string, string> = { Jaipur: "India", Osaka: "Japan", Lyon: "France", Nairobi: "Kenya", Quito: "Ecuador" };
const HOME: Record<string, string> = { A: "Jaipur", B: "Osaka", C: "Lyon", D: "Nairobi", E: "Quito" };
const never = () => new Promise<never>(() => {});
const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));
/** One free service per column, named after it. */
const ports = (answer: (column: string, input: string) => unknown): Ports => ({
  find: async ({ purpose, column }) => (purpose === "confirm" ? [] : [{ id: column, name: column, asks: [{ service: column, name: column, paid: false, sig: "", template: { route_id: column, query: { q: "{input}" } } }] }]),
  ask: async (ask, input) => { const v = await answer(ask.service, input); return understand({ status: 200, body: { v } }, 1); },
});
const list = (columns: Table["columns"], known: string[][], blanks: string[]): Table => ({ columns, rows: [...known, ...blanks.map((b) => columns.map((_, i) => (i ? "" : b)))] });
const places = (names: string[]) => list([{ name: "City", from: 0 }, ...names.map((name) => ({ name, from: 0 }))], ["Jaipur", "Osaka", "Lyon"].map((c) => [c, ...names.map(() => COUNTRY[c]!)]), ["Nairobi", "Quito"]);

it("returns what it has when time runs out", async () => {
  const start = Date.now();
  const { cells, unfinished } = await fillTable(places(["Fast", "Slow"]), ports((column, city) => (column === "Slow" ? never() : COUNTRY[city])), { deadlineMs: 50 });
  expect(Date.now() - start).toBeLessThan(500);
  expect([cells[3]![1]?.value, cells[4]![1]?.value]).toEqual(["Kenya", "Ecuador"]);
  expect(unfinished).toEqual([{ row: "Nairobi", column: "Slow" }, { row: "Quito", column: "Slow" }]);
});
it("never makes a country surer than the city it came from", async () => {
  const table = list([{ name: "Company", from: 0 }, { name: "City", from: 0 }, { name: "Country", from: 1 }], ["A", "B", "C"].map((c) => [c, HOME[c]!, COUNTRY[HOME[c]!]!]), ["D"]);
  const base = ports((column, input) => (column === "City" ? HOME : COUNTRY)[input]);
  const find: Ports["find"] = async (job) => (job.purpose === "confirm" && job.column === "Country" ? [{ id: "wiki", name: "wiki", asks: [{ service: "wiki", name: "wiki", paid: false, sig: "", template: { route_id: "wiki", query: { q: "{input}" } } }] }] : base.find(job));
  const { cells } = await fillTable(table, { find, ask: async (ask, input) => (ask.service === "wiki" ? understand({ status: 200, body: { title: input, description: `City in ${COUNTRY[input]}` } }, 1) : base.ask(ask, input)) });
  expect(cells[3]!.slice(1)).toMatchObject([{ state: "single" }, { value: "Kenya", state: "single", check: { agrees: true }, why: expect.stringContaining("Only as sure as City") }]);
});
it("lists what it had no time for when a wait is longer than the time left", async () => {
  const start = Date.now();
  const base = ports((_, city) => COUNTRY[city]);
  const { unfinished } = await fillTable(places(["Country"]), { ...base, ask: async (ask, input) => (input === "Quito" ? understand({ status: 429, wait: 13 }, 1) : base.ask(ask, input)) }, { deadlineMs: 200 });
  expect(Date.now() - start).toBeLessThan(700);
  expect(unfinished).toEqual([{ row: "Quito", column: "Country" }]);
});
it("fills a column from another column", async () => {
  const table = list([{ name: "Company", from: 0 }, { name: "City", from: 0 }, { name: "Country", from: 1 }], ["A", "B", "C"].map((c) => [c, HOME[c]!, COUNTRY[HOME[c]!]!]), ["D"]);
  const { cells, results, unfinished } = await fillTable(table, ports((column, input) => (column === "City" ? HOME : COUNTRY)[input]));
  expect(cells[3]!.map((c) => c?.value)).toEqual([undefined, "Nairobi", "Kenya"]);
  expect(results[2]?.winner?.ask.service).toBe("Country");
  expect(unfinished).toEqual([]);
});
it("examines columns together", async () => {
  const time = async (names: string[]) => { const start = Date.now(); await fillTable(places(names), ports(async (_, city) => { await wait(40); return COUNTRY[city]; })); return Date.now() - start; };
  const one = await time(["One"]);
  expect(await time(["One", "Two"])).toBeLessThan(one * 1.6);
});
it("keeps what was filled when a limit stops the rest, and says why", async () => {
  const limited = ports((column, city) => { if (column === "Paid") throw new Stopped("Limit reached."); return COUNTRY[city]; });
  const filled = await fillTable(places(["Free", "Paid"]), limited);
  expect(filled.cells[3]![1]?.value).toBe("Kenya");
  expect(filled.unfinished).toHaveLength(2);
  expect(filled.problem).toBe("Limit reached.");
});
it("doubts answers that share a reply with a doubted one", async () => {
  const { cells } = await fillTable(places(["Country"]), ports((_, city) => COUNTRY[city]));
  expect(cells[3]![1]).toMatchObject({ value: "Kenya", state: "single" });
});
