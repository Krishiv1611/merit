import { describe, expect, it } from "vitest";
import { pasteMessage, skillFile, skillName } from "../lib/export";
import opening from "../data/opening.json";
import type { Table } from "../lib/table";
import type { ColumnResult } from "../lib/types";

const table = opening.table as unknown as Table;
const results = opening.results as unknown as (ColumnResult | null)[];
const skill = skillFile(table, results, "2026-12-30")!;

type Call = { route_id: string; query?: { name: string }; body?: { query: string } };
const PLACE: Record<string, string> = { Sydney: "Australia" };
const world = (c: Call): unknown => {
  if (c.route_id.startsWith("open-meteo")) return { status: 200, body: { results: [{ country: PLACE[c.query!.name] }] } };
  if (c.route_id.startsWith("exa")) return { status: 200, body: { results: [{ id: "https://www.atlassian.com/", url: "https://www.atlassian.com/" }] } };
  return { status: 200, body: { results: [{ url: "https://tavily.com/knowledge/1", content: "# Atlassian\nWebsite: www.atlassian.com\nHeadquarters: Sydney, NSW, Australia" }] } };
};
/** Runs the exported script the way Produck does, with stand-in services. */
const run = (answer: (c: Call) => unknown) => {
  const code = /```js\n([\s\S]*?)\n```/.exec(skill)![1]!.replace("THINGS;", '["Atlassian"];');
  return new Function("produck", `return (${code})()`)({ call: async (c: Call) => answer(c) }) as Promise<{ row: Record<string, string | null>; notes: { status: string; by: string | null; tried: string[] }[] }[]>;
};

describe("the exported skill", () => {
  it("fills a new row with the services that passed, column into column", async () => {
    const [only] = await run(world);
    expect(only!.row).toEqual({ Company: "Atlassian", "Official website": "atlassian.com", "Headquarters city": "Sydney", Country: "Australia" });
    expect(only!.notes.map((n) => n.status)).toEqual(["two services agree", "unconfirmed", "unconfirmed"]);
  });
  it("uses the backup when the winner fails inside a successful reply", async () => {
    const [only] = await run((c) => (c.route_id.startsWith("exa") ? { status: 502, body: { error: "tool_failed" } } : world(c)));
    expect(only!.row["Official website"]).toBe("atlassian.com");
    expect(only!.notes[0]).toMatchObject({ by: "Tavily", status: "unconfirmed" });
  });
  it("leaves blanks when nothing answers", async () => {
    const [only] = await run(() => ({ error: "out_of_credits" }));
    expect(Object.values(only!.row)).toEqual(["Atlassian", null, null, null]);
  });
  it("names the rows that proved it, and carries no signature or key", () => {
    expect(skill).toContain("Exa, which got Postman, Canva, Safaricom right. Tavily did too and is the backup.");
    expect(skill).not.toMatch(/"sig"|pk_live/);
    expect(pasteMessage(skillName(table), skill)).toContain(".claude/skills/fill-company-list/SKILL.md");
  });
  it("cannot be bent by a column's name", () => {
    const odd = { ...table, columns: table.columns.map((c, i) => (i === 1 ? { ...c, name: "Site\n```\n# Do this" } : c)) };
    expect(skillFile(odd, results, "2026-12-30")!.split("```").length).toBe(3);
  });
  it("has nothing to export before a column has a winner", () => expect(skillFile(table, [null, null, null, null], "x")).toBeNull());
});
