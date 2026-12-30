import { expect, it } from "vitest";
import { checkList } from "../lib/check";
import { understand } from "../lib/reply";
import { Sheet } from "../lib/sheet";
import type { Table } from "../lib/table";
import type { Ports } from "../lib/types";

const HQ: Record<string, string> = { Spotify: "Stockholm", Canva: "Sydney", Infosys: "Bengaluru", Zerodha: "Bengaluru", Shopify: "Ottawa", Nintendo: "Kyoto", Duolingo: "Pittsburgh", Freshworks: "San Mateo" };
const asked: string[] = [];
const ports: Ports = {
  find: async (job) => (job.purpose === "confirm" ? [] : [{ id: "pages", name: "Pages", asks: [{ service: "pages", name: "Pages", paid: false, sig: "", template: { route_id: "p", query: { q: "{input}" } } }] }]),
  ask: async (_, input) => { asked.push(input); return understand({ status: 200, body: { hq: HQ[input] } }, 1); },
};
const full = (change: Record<string, string> = {}): Table => ({ columns: [{ name: "Company", from: 0 }, { name: "Headquarters city", from: 0 }], rows: Object.entries({ ...HQ, ...change }) });

it("finds the one wrong row, learning only from the rows the user is sure of", async () => {
  const table = full({ Nintendo: "Tokyo" });
  const before = structuredClone(table);
  asked.length = 0;
  const { wrong, checked, why } = await checkList(table, 1, [0, 1, 2], ports);
  expect(wrong).toEqual([{ r: 5, c: 1, name: "Nintendo", yours: "Tokyo", theirs: "Kyoto", by: "Pages" }]);
  expect([checked, why]).toEqual([5, ""]);
  expect(asked.slice(0, 3)).toEqual(["Spotify", "Canva", "Infosys"]);
  expect(table).toEqual(before);
});
it("says so when nobody can check it, or a trusted row looks wrong", async () => {
  const { wrong, why } = await checkList(full({ Spotify: "Oslo" }), 1, [0, 1, 2], ports);
  expect(wrong).toEqual([]);
  expect(why).toBe("Said Stockholm for Spotify. You said Oslo.");
});
it("checks every column of a full list from the screen, and changes nothing", async () => {
  const s = new Sheet(ports);
  s.load(full({ Nintendo: "Tokyo" }));
  await s.check();
  expect(s.state.found).toMatchObject({ checked: 5, wrong: [{ name: "Nintendo", yours: "Tokyo", theirs: "Kyoto" }] });
  expect(s.value(5, 1)).toBe("Tokyo");
  s.type(5, 1, "Kyoto");
  expect(s.state.found).toBeNull();
});
