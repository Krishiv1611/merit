import { expect, it } from "vitest";
import { audition } from "../lib/audition";
import { understand, type Raw } from "../lib/reply";
import type { Ports } from "../lib/types";

const COUNTRY: Record<string, string> = { Jaipur: "India", Osaka: "Japan", Lyon: "France", Quito: "Ecuador" };
const ports = (world: Record<string, (i: string) => Raw>, calls: string[] = []): Ports => ({
  find: async (job) => (job.purpose === "confirm" ? [] : Object.keys(world)).map((id) => ({ id, name: id, asks: [{ service: id, name: id, paid: false, sig: "s", template: { route_id: `${id}:get:/x`, query: { q: "{input}" } } }] })),
  ask: async (ask, input) => { calls.push(ask.service); return understand(world[ask.service]!(input), 1); },
});
const geo = (c: string): Raw => ({ status: 200, body: { country: COUNTRY[c] } });
const known: [string, string][] = [["Jaipur", "India"], ["Osaka", "Japan"], ["Lyon", "France"]];

it("hands over the winner, who failed and why, and a call that works", async () => {
  const result = await audition({ want: "Country", kind: "City", known }, ports({ geo, liar: (c) => ({ status: 200, body: { country: c === "Lyon" ? "Monaco" : COUNTRY[c] } }), down: () => ({ status: 502 }) }), { retryWaitMs: 0 });
  expect(result).toMatchObject({ question: "Country of a City", winner: { name: "geo", route: "geo:get:/x", reads: "country, up to the comma", verdict: "passed" }, backup: null, why: "" });
  expect(result.winner!.checks.map((c) => c.right)).toEqual([true, true, true]);
  expect(result.others.map((o) => [o.name, o.verdict, o.why])).toEqual(expect.arrayContaining([["liar", "wrong", "Said Monaco for Lyon. You said France."], ["down", "unavailable", "down answered 502."]]));
  const call = new Function("produck", `return (${result.winner!.call})`)({ call: async (r: { query: { q: string } }) => geo(r.query.q) });
  expect(await call("Quito")).toBe("Ecuador");
  expect(result.winner!.file).toContain("export async function lookup");
});
it("says what is missing before it asks anyone", async () => {
  const calls: string[] = [];
  expect(await audition({ want: "Country", kind: "City", known: known.slice(0, 2) }, ports({ geo }, calls))).toMatchObject({ winner: null, others: [], why: "Fill in 1 more answer you know." });
  expect(calls).toEqual([]);
});
it("says which of your answers the services disagree with", async () => {
  const typo: [string, string][] = [["Osaka", "China"], known[0]!, known[2]!];
  const { winner, why } = await audition({ want: "Country", kind: "City", known: typo }, ports({ geo, atlas: (c) => ({ status: 200, body: { land: COUNTRY[c] } }) }), { retryWaitMs: 0 });
  expect(winner).toBeNull();
  expect(why).toBe("Two services say Japan for Osaka. You said China. Check that row.");
});
it("returns in time when nobody answers", async () => {
  const slow: Ports = { ...ports({ geo }), ask: () => new Promise(() => {}) };
  expect(await audition({ want: "Country", kind: "City", known }, slow, { deadlineMs: 60 })).toMatchObject({ winner: null, why: "The services took too long. Try again." });
});
