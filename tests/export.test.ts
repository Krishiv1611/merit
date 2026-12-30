import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { pasteMessage, skillFile, skillName } from "../lib/export";
import { fillTable } from "../lib/fill";
import { fillTemplate } from "../lib/plan";
import { understand, type Raw } from "../lib/reply";
import opening from "./fixtures/opening.json";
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
    expect(only!.notes.map((n) => n.status)).toEqual(["confirmed", "unconfirmed", "confirmed"]);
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
  it("survives columns named like the script's own parts", () => {
    const odd = { ...table, columns: table.columns.map((c, i) => ({ ...c, name: ["PLAN", "FIRST_COLUMN", "$&", "Country"][i]! })) };
    const code = /```js\n([\s\S]*?)\n```/.exec(skillFile(odd, results, "2026-12-30")!)![1]!;
    expect(code).toContain('const first = "PLAN";');
    expect(code).toContain('"column": "FIRST_COLUMN"');
    expect(code).toContain('"column": "$&"');
  });
  it("has nothing to export before a column has a winner", () => expect(skillFile(table, [null, null, null, null], "x")).toBeNull());
});

describe("the exported skill beside the app", () => {
  type World = Record<string, (input: string) => Raw | Promise<Raw>>;
  const ok = (body: unknown): Raw => ({ status: 200, body });
  const HOME: Record<string, string> = { Spotify: "Stockholm", Canva: "Sydney", Nintendo: "Kyoto", Safaricom: "Nairobi", Freshworks: "San Mateo, California", Postman: "San Francisco" };
  const LAND: Record<string, string> = { Stockholm: "Sweden", Sydney: "Australia", Kyoto: "Japan", Nairobi: "Kenya", "San Mateo": "Philippines", "San Francisco": "United States" };
  const known = ["Spotify", "Canva", "Nintendo"].map((c) => [c, HOME[c]!, LAND[HOME[c]!]!]);
  const written = (answer: string, title: string) => ok({ output: { content: { answer } }, results: [{ title }] });
  const asker = (c: string) => written(HOME[c]!, `${c} | About us`);
  const geo = (c: string) => ok({ results: [{ name: c.split(",")[0], admin1: c.split(",")[1]?.trim() ?? "", country: c === "San Mateo, California" ? "United States" : LAND[c] }] });
  const wiki = (c: string) => ok({ extract: c in HOME ? `${c} is a company based in ${HOME[c]}.` : c.startsWith("San Mateo") ? "San Mateo is a city in San Mateo County, California, United States." : `${c} is a city in ${LAND[c]}.` });
  const POSTED = ["asker", "asker2", "web"];

  /** Fills the same list with the app and with the script it exports, against the same services. */
  const both = async (name: string, world: World, other?: Table) => {
    const seen = async (id: string, input: string) => world[id]!(input);
    const service = (id: string) => ({ id, name: id, asks: [{ service: id, name: id, paid: POSTED.includes(id), sig: "", template: POSTED.includes(id) ? { route_id: id, body: { query: "{input} City", shape: { type: "object", description: "City" } } } : { route_id: id, query: { q: "{input}" } } }] });
    const list: Table = other ?? { columns: [{ name: "Company", from: 0 }, { name: "City", from: 0 }, { name: "Country", from: 1 }], rows: [...known, [name, "", ""]] };
    const inTime = async <T>(job: Promise<T>) => { await vi.advanceTimersByTimeAsync(60_000); return job; };
    const app = await inTime(fillTable(list, {
      find: async (job) => Object.keys(world).filter((id) => (job.purpose === "confirm" ? ["wiki", "web"].includes(id) : job.column === "City" ? id.startsWith("asker") : id.startsWith("geo"))).map(service),
      ask: async (ask, input) => understand(await seen(ask.service, input), 1),
    }, { deadlineMs: 50_000 }));
    const text = skillFile(list, app.results, "2026-12-31")!;
    const code = /```js\n([\s\S]*?)\n```/.exec(text)![1]!.replace("THINGS;", `${JSON.stringify([name])};`);
    const call = async (r: { route_id: string; query?: { q: string }; body?: { query: string; shape: unknown } }) => {
      if (r.body) expect(r.body.shape).toEqual({ type: "object", description: "City" });
      return seen(r.route_id, r.query?.q ?? r.body!.query.replace(/ City$/, ""));
    };
    const [script] = (await inTime(new Function("produck", `return (${code})()`)({ call }))) as { row: Record<string, string | null>; notes: { column: string; status: string }[] }[];
    const cells = app.cells[3]!;
    const fromApp = [1, 2].map((c) => [cells[c]!.value || null, cells[c]!.state === "blank" ? "not found" : cells[c]!.state]);
    const fromScript = list.columns.slice(1).map(({ name: c }) => [script!.row[c], script!.notes.find((n) => n.column === c)!.status]);
    expect(fromScript).toEqual(fromApp);
    return fromScript;
  };
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it("confirms what a second source states", async () => {
    expect(await both("Safaricom", { asker, geo, wiki })).toEqual([["Nairobi", "confirmed"], ["Kenya", "confirmed"]]);
  });
  it("moves to the backup when the winner fails inside a successful reply", async () => {
    const down = (c: string): Raw => (c === "Safaricom" ? { status: 502, body: { error: "tool_failed" } } : asker(c));
    expect(await both("Safaricom", { asker: down, asker2: asker, geo, wiki })).toEqual([["Nairobi", "confirmed"], ["Kenya", "confirmed"]]);
  });
  it("leaves a blank when no page names the thing", async () => {
    expect(await both("Zyqvorn Labs", { asker: (c) => (c in HOME ? asker(c) : written("Pune, India", "zyvor")), geo, wiki })).toEqual([[null, "not found"], [null, "not found"]]);
  });
  it("leaves a blank for a shrug", async () => {
    expect((await both("Acme", { asker: (c) => (c in HOME ? asker(c) : written("Unknown", "Acme")), geo, wiki }))[0]).toEqual([null, "not found"]);
  });
  it("marks a disagreement", async () => {
    const other = (c: string) => (c === "Safaricom" ? written("Mombasa", c) : asker(c));
    const cities = await both("Safaricom", { asker, asker2: other, geo, wiki: () => ok({ extract: "Nothing useful." }) });
    expect(cities[0]![1]).toBe("unconfirmed");
  });
  it("tries again after one refusal", async () => {
    let refuse = false;
    const shy = (c: string): Raw => { if (c !== "Safaricom") return asker(c); refuse = !refuse; return refuse ? { error: "out_of_credits" } : asker(c); };
    expect(await both("Safaricom", { asker: shy, geo, wiki })).toEqual([["Nairobi", "confirmed"], ["Kenya", "confirmed"]]);
  });
  it("asks again with the fuller name of a place", async () => {
    expect(await both("Freshworks", { asker, geo, wiki })).toEqual([["San Mateo", "confirmed"], ["United States", "confirmed"]]);
  });
  it("takes US and United States for the same country", async () => {
    const code = (c: string) => (c === "San Francisco" ? ok({ results: [{ country: "US" }] }) : geo(c));
    expect((await both("Postman", { asker, geo: code, geo2: geo, wiki: () => ok({ extract: "x" }) }))[1]![1]).toBe("confirmed");
  });
  it("flags an answer that nobody backs, and still confirms the next one", async () => {
    const web = (c: string) => ok({ extract: c === "Safaricom" ? "Safaricom is somewhere." : `${c} is in ${LAND[c]}.` });
    expect((await both("Safaricom", { asker, geo, wiki: web })).map((c) => c[1])).toEqual(["unconfirmed", "confirmed"]);
  });
  it("doubts an answer that shares a reply with a doubted one", async () => {
    const ZONE: Record<string, [string, string]> = { Jaipur: ["India", "Asia/Kolkata"], Osaka: ["Japan", "Asia/Tokyo"], Lyon: ["France", "Europe/Paris"], Kochi: ["Japan", "Asia/Tokyo"] };
    const list: Table = { columns: ["City", "Country", "Time zone"].map((name) => ({ name, from: 0 })), rows: [...["Jaipur", "Osaka", "Lyon"].map((c) => [c, ...ZONE[c]!]), ["Kochi", "", ""]] };
    const place = (c: string) => ok({ results: [{ country: ZONE[c]![0], timezone: ZONE[c]![1] }] });
    const web = () => ok({ results: [{ content: "Kochi is in Kerala. A flight there from Asia/Tokyo takes nine hours." }] });
    expect((await both("Kochi", { geo: place, web }, list)).map((c) => c[1])).toEqual(["unconfirmed", "unconfirmed"]);
  });
  it("never repeats a paid call that failed, in either", async () => {
    const calls: string[] = [];
    const down = (c: string): Raw => { calls.push(c); return c === "Safaricom" ? { status: 502 } : asker(c); };
    expect(await both("Safaricom", { asker: down, geo, wiki })).toEqual([[null, "not found"], [null, "not found"]]);
    expect(calls.filter((c) => c === "Safaricom")).toHaveLength(2); // once by the app, once by the script
  });
  it("leaves a failed paid service alone for the other names too", async () => {
    const code = /```js\n([\s\S]*?)\n```/.exec(skill)![1]!.replace("THINGS;", '["A", "B", "C"];');
    const calls: string[] = [];
    const job = new Function("produck", `return (${code})()`)({ call: async (r: { route_id: string }) => { calls.push(r.route_id); return { status: 502 }; } });
    await vi.advanceTimersByTimeAsync(20_000);
    await job;
    // The three names go out together, so each service can fail three times at most, and never again after that.
    for (const id of ["exa", "tavily"]) expect(calls.filter((c) => c.startsWith(id)).length).toBeLessThanOrEqual(3);
  });
  it("starts no new call when it is about to run out of time", async () => {
    const at: number[] = [];
    const begun = Date.now();
    const code = /```js\n([\s\S]*?)\n```/.exec(skill)![1]!.replace("THINGS;", '["A", "B", "C"];');
    const slow = async () => { at.push(Date.now() - begun); await new Promise((done) => setTimeout(done, 4700)); return { status: 200, body: { results: [] } }; };
    void new Function("produck", `return (${code})()`)({ call: slow });
    await vi.advanceTimersByTimeAsync(20_000);
    expect(Math.max(...at)).toBeLessThanOrEqual(9000);
  });
  it("stops before Produck's 15 seconds and says what it didn't reach", async () => {
    const never = () => new Promise<Raw>(() => {});
    const code = /```js\n([\s\S]*?)\n```/.exec(skill)![1]!.replace("THINGS;", '["Atlassian"];');
    let done: { row: Record<string, string | null>; notes: { column: string; status: string }[] }[] | null = null;
    void new Function("produck", `return (${code})()`)({ call: never }).then((r: typeof done) => (done = r));
    await vi.advanceTimersByTimeAsync(13_000);
    expect(done).not.toBeNull();
    expect(done![0]!.notes.map((n) => n.status)).toContain("not reached");
    expect(done![0]!.row[table.columns[1]!.name]).toBeNull();
  });
});
