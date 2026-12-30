import { describe, expect, it } from "vitest";
import { Merit, pickRows, says, settleRow } from "../lib/merit";
import { understand, type Raw } from "../lib/reply";
import type { Table } from "../lib/table";
import type { Cell, LogLine, Ports, Service } from "../lib/types";

const service = (id: string, paid = false): Service => ({ id, name: id, asks: [{ service: id, name: id, paid, sig: "", template: { route_id: `${id}:get:/x`, query: { name: "{input}" } } }] });
const ok = (body: unknown): Raw => ({ status: 200, body });
const refused: Raw = { error: "out_of_credits" };
type World = Record<string, (input: string, n: number) => Raw>;

function setup(world: World, { answer = Object.keys(world), confirm = [] as string[], paid = [] as string[] } = {}) {
  const calls: string[] = [];
  const log: LogLine[] = [];
  const ports: Ports = {
    find: async (job) => (job.purpose === "answer" ? answer : confirm).map((id) => service(id, paid.includes(id))),
    ask: async (ask, input) => {
      const id = `${ask.service}:${input}`;
      calls.push(id);
      return understand(world[ask.service]!(input, calls.filter((c) => c === id).length), 5);
    },
  };
  return { merit: new Merit({ ports, log: (l) => log.push(l), retryWaitMs: 0 }), calls, log };
}

const COUNTRY: Record<string, string> = { Jaipur: "India", Osaka: "Japan", Lyon: "France", Nairobi: "Kenya", Bangalore: "Pakistan" };
const table: Table = { columns: [{ name: "City", from: 0 }, { name: "Country", from: 0 }], rows: [["Jaipur", "India"], ["Osaka", "Japan"], ["Lyon", "France"], ["Nairobi", ""], ["Bangalore", ""]] };
const good = (c: string) => ok({ results: [{ country: COUNTRY[c] }] });
const wiki = (c: string) => ok({ extract: c === "Bangalore" ? "Bengaluru is the capital of Karnataka, India." : `${c} is a city in ${COUNTRY[c]}.` });

describe("examineColumn", () => {
  it("seats services, drops the wrong one early, and keeps a winner and backup", async () => {
    const { merit, calls } = setup({ geo: good, atlas: good, liar: (c) => ok({ country: c === "Lyon" ? "Monaco" : COUNTRY[c] }), chat: () => ok({ text: "hello" }) });
    const result = await merit.examineColumn(table, 1);
    expect([result.winner?.ask.service, result.backup?.ask.service].sort()).toEqual(["atlas", "geo"]);
    expect(result.winner?.proven).toBe(1);
    expect(result.trials.find((t) => t.service === "liar")).toMatchObject({ verdict: "wrong", why: "Said Monaco for Lyon. You said France." });
    expect(calls.filter((c) => c.startsWith("chat"))).toHaveLength(2);
  });
  it("never calls a service that is down wrong", async () => {
    const { merit } = setup({ down: () => ({ status: 502, body: { error: "tool_failed" } }) });
    const result = await merit.examineColumn(table, 1);
    expect(result.trials[0]).toMatchObject({ verdict: "unavailable" });
    expect(result).toMatchObject({ winner: null, why: "The services didn't answer. Try again in a minute." });
  });
  it("gives a false out_of_credits one slower retry", async () => {
    const { merit, calls } = setup({ shy: (c, n) => (c === "Osaka" && n === 1 ? { error: "out_of_credits" } : good(c)) });
    expect((await merit.examineColumn(table, 1)).winner?.ask.service).toBe("shy");
    expect(calls.filter((c) => c === "shy:Osaka")).toHaveLength(2);
  });
  it("waits out a refusal, up to three more tries", async () => {
    const { merit, calls } = setup({ shy: (c, n) => (c === "Osaka" && n <= 3 ? refused : good(c)) }, { paid: ["shy"] });
    expect((await merit.examineColumn(table, 1)).winner?.ask.service).toBe("shy");
    expect(calls.filter((c) => c === "shy:Osaka")).toHaveLength(4);
  });
  it("stops waiting once one call was refused every time, and says so", async () => {
    const { merit, calls } = setup({ a: () => refused, b: () => refused, c: () => refused }, { paid: ["a", "b", "c"] });
    const result = await merit.examineColumn(table, 1);
    expect(calls.length).toBeLessThanOrEqual(9);
    expect(result.why).toBe("Produck is refusing its paid services right now. It is busy, or this account's credits are used up or on hold. Free services still work. Try again in a few minutes, or use your own key.");
  });
  it("never repeats a paid call that failed, and leaves that service alone for the rest of the list", async () => {
    const world: World = { rich: (c) => (c === "Nairobi" ? { status: 502, body: {} } : good(c)), open: () => ok({ x: "no" }) };
    const { merit, calls } = setup(world, { paid: ["rich"] });
    const result = await merit.examineColumn(table, 1);
    expect(result.winner?.ask.service).toBe("rich");
    expect(await merit.fillCell(table, 1, "Nairobi", result)).toMatchObject({ state: "blank", why: "rich answered 502." });
    expect(await merit.fillCell(table, 1, "Bangalore", result)).toMatchObject({ state: "blank", why: "rich failed earlier in this list, so it isn't asked again." });
    expect(calls.filter((c) => c === "rich:Nairobi")).toHaveLength(1);
    expect(calls).not.toContain("rich:Bangalore");
  });
  it("still repeats a free call that failed, and keeps asking that service", async () => {
    const { merit, calls } = setup({ open: (c) => (c === "Nairobi" ? { status: 502, body: {} } : good(c)) });
    const result = await merit.examineColumn(table, 1);
    await merit.fillCell(table, 1, "Nairobi", result);
    expect(calls.filter((c) => c === "open:Nairobi").length).toBeGreaterThan(1);
    expect((await merit.fillCell(table, 1, "Bangalore", result)).value).toBe("Pakistan");
  });
  it("doesn't drop a paid service for a call that was never sent on", async () => {
    const { merit } = setup({ rich: (c) => (c === "Nairobi" ? { error: "preflight_failed" } : good(c)) }, { paid: ["rich"] });
    const result = await merit.examineColumn(table, 1);
    await merit.fillCell(table, 1, "Nairobi", result);
    expect((await merit.fillCell(table, 1, "Bangalore", result)).value).toBe("Pakistan");
  });
  it("says when paid services are paused", async () => {
    const ports: Ports = { find: async (job) => (job.purpose === "answer" ? [service("rich", true)] : []), ask: async () => ({ ok: false, why: "is paused", again: false, paused: true, ms: 0 }) };
    expect((await new Merit({ ports }).examineColumn(table, 1)).why).toBe("Paid services are paused for now, because several calls failed and each one ties up credits for a day. Free services still work, or use your own key.");
  });
  it("ends a wait at once when stopped", async () => {
    const stop = new AbortController();
    const asked: string[] = [];
    const ports: Ports = { find: async () => [service("a", true)], ask: async (_, input) => { asked.push(input); return understand(refused, 1); } };
    const job = new Merit({ ports, signal: stop.signal }).examineColumn(table, 1);
    setTimeout(() => stop.abort(), 20);
    await expect(job).rejects.toThrow();
    expect(asked).toHaveLength(1);
  }, 1000);
  it("leaves out services that were taken out", async () => {
    const { merit } = setup({ geo: good, atlas: good });
    const result = await merit.examineColumn(table, 1, { without: ["geo"] });
    expect(result).toMatchObject({ winner: { ask: { service: "atlas" } }, backup: null });
  });
  it("pays only until two services have passed", async () => {
    const one = setup({ open: good, rich: good, richer: good }, { paid: ["rich", "richer"] });
    const result = await one.merit.examineColumn(table, 1);
    expect([result.winner?.ask.service, result.backup?.ask.service]).toEqual(["open", "rich"]);
    expect(one.calls.some((c) => c.startsWith("richer"))).toBe(false);
    const two = setup({ open: good, atlas: good, rich: good }, { paid: ["rich"] });
    await two.merit.examineColumn(table, 1);
    expect(two.calls.some((c) => c.startsWith("rich"))).toBe(false);
    const paid = setup({ rich: good, open: () => ok({ x: "no" }) }, { paid: ["rich"] });
    expect((await paid.merit.examineColumn(table, 1)).winner?.ask.service).toBe("rich");
  });
  it("doesn't wait out a refusal just to find a backup", async () => {
    const { merit, calls } = setup({ open: good, rich: () => refused }, { paid: ["rich"] });
    expect(await merit.examineColumn(table, 1)).toMatchObject({ winner: { ask: { service: "open" } }, backup: null });
    expect(calls.filter((c) => c.startsWith("rich"))).toHaveLength(1);
  });
  it("makes no paid call at all when only free ones are wanted", async () => {
    const asked: string[] = [];
    const way = (id: string, paid: boolean, route = id) => ({ service: id, name: id, paid, sig: "", template: { route_id: route, query: { name: "{input}" } } });
    const ports: Ports = {
      find: async (job) => (job.purpose === "answer" ? [{ id: "mixed", name: "mixed", asks: [way("mixed", true, "mixed:paid"), way("mixed", false, "mixed:free")] }, { id: "rich", name: "rich", asks: [way("rich", true)] }] : [{ id: "check", name: "check", asks: [way("check", true)] }]),
      ask: async (ask, input) => { asked.push(ask.template.route_id); expect(ask.paid).toBe(false); return understand(good(input), 1); },
    };
    const merit = new Merit({ ports, freeOnly: true });
    const result = await merit.examineColumn(table, 1);
    expect(result.winner?.ask.template.route_id).toBe("mixed:free");
    expect(await merit.fillCell(table, 1, "Nairobi", result)).toMatchObject({ value: "Kenya", state: "unconfirmed" });
    const saved = { ...result, winner: { ...result.winner!, ask: way("rich", true) }, backup: null };
    expect(await merit.fillCell(table, 1, "Nairobi", saved)).toMatchObject({ value: "", state: "blank", why: "rich costs credits, so it needs your own Produck key." });
    expect(new Set(asked)).toEqual(new Set(["mixed:free"]));
  });
  it("says so when only paid services offer the answer", async () => {
    const only = new Merit({ freeOnly: true, ports: { find: async (job) => (job.purpose === "answer" ? [service("rich", true)] : []), ask: async () => { throw new Error("must not be called"); } } });
    expect((await only.examineColumn(table, 1)).why).toBe("Only services that cost credits offer this. Use your own Produck key to try them.");
  });
  it("keeps the confirming services with the result, free ones first", async () => {
    const { merit } = setup({ geo: good, rich: good, wiki }, { answer: ["geo"], confirm: ["rich", "wiki"], paid: ["rich"] });
    expect((await merit.examineColumn(table, 1)).confirm?.map((a) => a.service)).toEqual(["wiki", "rich"]);
  });
  it("still has a winner when looking for confirming services fails", async () => {
    const { merit } = setup({ geo: good });
    const find = async (job: Parameters<Ports["find"]>[0]) => { if (job.purpose === "confirm") throw new Error("down"); return [service("geo")]; };
    const lame = new Merit({ ports: { find, ask: async (_, input) => understand(good(input), 1) } });
    expect(await lame.examineColumn(table, 1)).toMatchObject({ winner: { ask: { service: "geo" } }, confirm: [] });
    expect((await merit.examineColumn(table, 1)).confirm).toEqual([]);
  });
});

describe("accepting another spelling", () => {
  it("lets a good service back in when the user says its answer counts", async () => {
    const city = { ...table, rows: table.rows.map((r) => (r[0] === "Osaka" ? ["Osaka", "Nippon"] : r)) };
    expect((await setup({ geo: good }).merit.examineColumn(city, 1)).winner).toBeNull();
    expect((await setup({ geo: good }).merit.examineColumn({ ...city, also: { "1:1": ["Japan"] } }, 1)).winner?.ask.service).toBe("geo");
  });
});

describe("fillCell", () => {
  it("confirms an answer that a second source states, and flags one it doesn't", async () => {
    const { merit } = setup({ geo: good, wiki }, { answer: ["geo"], confirm: ["wiki"] });
    const result = await merit.examineColumn(table, 1);
    expect(await merit.fillCell(table, 1, "Nairobi", result)).toMatchObject({ value: "Kenya", state: "confirmed", source: { name: "geo", where: "results.0.country" }, check: { name: "wiki", words: "Nairobi is a city in Kenya." } });
    expect(await merit.fillCell(table, 1, "Bangalore", result)).toMatchObject({ value: "Pakistan", state: "unconfirmed", why: "No second source backs this up." });
  });
  it("uses the backup as the second opinion and shows a disagreement", async () => {
    const { merit } = setup({ geo: good, atlas: (c) => (c === "Bangalore" ? ok({ results: [{ country: "India" }] }) : good(c)) });
    const result = await merit.examineColumn(table, 1);
    const cell = await merit.fillCell(table, 1, "Bangalore", result);
    expect(cell.state).toBe("unconfirmed");
    expect(cell.why).toMatch(/says (India|Pakistan)\./);
  });
  it("moves to the backup when the winner fails, and says so", async () => {
    const { merit } = setup({ geo: (c) => (c === "Nairobi" ? { error: "boom" } : good(c)), atlas: good });
    const both = await merit.examineColumn(table, 1);
    const [winner, backup] = both.winner!.ask.service === "geo" ? [both.winner, both.backup] : [both.backup, both.winner];
    expect(await merit.fillCell(table, 1, "Nairobi", { ...both, winner, backup })).toMatchObject({ value: "Kenya", source: { service: "atlas" }, why: expect.stringContaining("geo boom.") });
  });
  it("leaves a blank, with the reason, rather than the wrong kind of answer", async () => {
    const { merit } = setup({ geo: (c) => (c === "Nairobi" ? ok({ results: [{ country: null }] }) : good(c)) });
    const result = await merit.examineColumn(table, 1);
    expect(await merit.fillCell(table, 1, "Nairobi", result)).toMatchObject({ value: "", state: "blank", why: "geo had no answer." });
    expect(await merit.fillCell(table, 1, "", result)).toMatchObject({ state: "blank", why: "Needs City first." });
  });
});

describe("a service that is asked in words", () => {
  const asker = (posted: string[], world: World) => {
    const made = setup(world);
    const words = (id: string): Service => ({ ...service(id), asks: [{ ...service(id).asks[0]!, template: { route_id: `${id}:post:/search`, body: { query: "{input} Country" } } }] });
    const ports: Ports = { find: async (job) => (job.purpose === "answer" ? ["asker"] : ["web"].filter((id) => id in world)).map((id) => (posted.includes(id) ? words(id) : service(id))), ask: async (ask, input) => understand(world[ask.service]!(input, 1), 5) };
    return { ...made, merit: new Merit({ ports, retryWaitMs: 0 }) };
  };
  const written = (answer: string, title: string) => ok({ output: { content: { answer } }, results: [{ title }] });
  it("gets no credit for an answer when none of its pages name the thing", async () => {
    const { merit } = asker(["asker"], { asker: (c) => (c === "Zyqvorn Labs" ? written("Pune, India", "zyvor") : written(COUNTRY[c]!, `${c} facts`)) });
    const result = await merit.examineColumn(table, 1);
    expect(await merit.fillCell(table, 1, "Zyqvorn Labs", result)).toMatchObject({ value: "", state: "blank", why: "asker found no page that mentions “Zyqvorn Labs”." });
  });
  it("can still be backed up by a search that was also told whose row it is", async () => {
    const world: World = { asker: (c) => written(COUNTRY[c]!, `${c} facts`), web: () => ok({ results: [{ content: "Nairobi is in Kenya." }] }) };
    const { merit } = asker(["asker", "web"], world);
    const result = await merit.examineColumn(table, 1);
    expect(await merit.fillCell(table, 1, "Nairobi", result, { subject: "Safaricom" })).toMatchObject({ value: "Kenya", state: "confirmed" });
  });
});

describe("an answer further down than usual", () => {
  const cards = (c: string) => (c === "Nairobi" || c === "Quito" ? ok({ results: [{ content: "News" }, { content: `Country: ${c === "Nairobi" ? "Kenya" : "Peru"}` }] }) : ok({ results: [{ content: `Country: ${COUNTRY[c]}` }] }));
  it("counts only when a second source says the same", async () => {
    const { merit } = setup({ cards, wiki: (c) => ok({ extract: `${c} is a city in ${c === "Quito" ? "Ecuador" : COUNTRY[c]}.` }) }, { answer: ["cards"], confirm: ["wiki"] });
    const result = await merit.examineColumn(table, 1);
    expect(await merit.fillCell(table, 1, "Nairobi", result)).toMatchObject({ value: "Kenya", state: "confirmed", why: expect.stringContaining("further down") });
    expect(await merit.fillCell(table, 1, "Quito", result)).toMatchObject({ value: "", state: "blank" });
  });
});

it("keeps the time of a reused reply with the answer", async () => {
  const from = "2026-12-31T08:32:00.000Z";
  const merit = new Merit({ ports: { find: async (job) => (job.purpose === "answer" ? [service("geo")] : []), ask: async (_, input) => ({ ...understand(good(input), 1), ...(input === "Nairobi" && { from }) }) as ReturnType<typeof understand> } });
  const result = await merit.examineColumn(table, 1);
  expect((await merit.fillCell(table, 1, "Nairobi", result)).source?.from).toBe(from);
  expect((await merit.fillCell(table, 1, "Bangalore", result)).source).not.toHaveProperty("from");
});

describe("a column fed by another column", () => {
  const origin = (words: string) => ({ service: "cards", name: "Cards", sent: { route_id: "c" }, words, where: "x", ms: 1 });
  const geo = (c: string) => {
    if (c === "San Mateo") return ok({ results: [{ country: "Philippines" }] });
    if (c === "San Mateo, United States") return ok({ results: [{ country: "United States" }] });
    return good(c);
  };
  it("asks again with the source's own words when the bare name means somewhere else", async () => {
    const { merit } = setup({ geo });
    const result = await merit.examineColumn(table, 1);
    const cell = await merit.fillCell(table, 1, "San Mateo", result, { subject: "Freshworks", origin: origin("Headquarters: San Mateo, California, United States") });
    expect(cell).toMatchObject({ value: "United States", state: "confirmed" });
    expect(cell.why).toBe("“San Mateo” alone gave Philippines. Asked again as “San Mateo, United States”, because Cards wrote “San Mateo, California, United States”.");
  });
  const twoTowns = (state: string) => (c: string) => (c === "San Mateo" ? ok({ results: [{ country: "Philippines" }] }) : c === "San Mateo, California" ? ok({ results: [{ name: "San Mateo", admin1: state, country: "United States" }] }) : good(c));
  const article = () => ok({ extract: "San Mateo is a city in San Mateo County, California, United States." });
  const fromHq = { subject: "Freshworks", origin: origin("San Mateo, California") };
  it("trusts the fuller name when the reply is about that very place and someone else agrees", async () => {
    const { merit } = setup({ geo: twoTowns("California"), article }, { answer: ["geo"], confirm: ["article"] });
    const cell = await merit.fillCell(table, 1, "San Mateo", await merit.examineColumn(table, 1), fromHq);
    expect(cell).toMatchObject({ value: "United States", state: "confirmed", check: { name: "article" } });
    expect(cell.why).toMatch(/^“San Mateo” alone gave Philippines\. Asked again as “San Mateo, California”/);
  });
  it("stays in doubt when the reply to the fuller name isn't about that place", async () => {
    const { merit } = setup({ geo: twoTowns("Oregon"), article }, { answer: ["geo"], confirm: ["article"] });
    expect((await merit.fillCell(table, 1, "San Mateo", await merit.examineColumn(table, 1), fromHq)).state).toBe("unconfirmed");
  });
  it("flags an answer that the row's own source contradicts", async () => {
    const { merit } = setup({ geo: good, wiki: () => ok({ x: "Bangalore Town is in Pakistan." }) }, { answer: ["geo"], confirm: ["wiki"] });
    const result = await merit.examineColumn(table, 1);
    expect(await merit.fillCell(table, 1, "Bangalore", result, { origin: origin("Headquarters: Bangalore, Karnataka, India") })).toMatchObject({ value: "Pakistan", state: "unconfirmed", why: "Cards wrote “Bangalore, Karnataka, India”, which doesn't say Pakistan." });
  });
  it("confirms from the source's own words without another call", async () => {
    const { merit, calls } = setup({ geo });
    const result = await merit.examineColumn(table, 1);
    const before = calls.length;
    expect(await merit.fillCell(table, 1, "Nairobi", result, { origin: origin("Headquarters: Nairobi, Nairobi County, Kenya") })).toMatchObject({ value: "Kenya", state: "confirmed" });
    expect(calls.length).toBe(before + 1);
  });
  it("does not accept a second source that is about somewhere else", async () => {
    const { merit } = setup({ geo, web: () => ok({ results: [{ content: "Manila is in the Philippines." }] }) }, { answer: ["geo"], confirm: ["web"] });
    const result = await merit.examineColumn(table, 1);
    expect((await merit.fillCell(table, 1, "San Mateo", result, { subject: "Freshworks" })).state).toBe("unconfirmed");
  });
});

describe("settleRow", () => {
  const cell = (state: Cell["state"], input: string, body: boolean): Cell => ({
    value: "x", state, why: "", source: { service: "geo", name: "geo", sent: { route_id: "g", query: { name: input } }, words: "", where: "", ms: 1 },
    check: { service: "w", name: "w", sent: body ? { route_id: "w", body: { query: "q" } } : { route_id: "w", query: { q: "q" } }, words: "", ms: 1, agrees: true, answer: "x" },
  });
  it("doubts an answer from the same reply as a doubted one, unless a lookup confirmed it", () => {
    const doubted = { ...cell("unconfirmed", "Kochi", false), check: null };
    const states = (cells: (Cell | null)[]) => settleRow(cells, ["City", "Country", "Time zone"]).map((c) => c?.state);
    expect(states([null, doubted, cell("confirmed", "Kochi", true)])).toEqual([undefined, "unconfirmed", "unconfirmed"]);
    expect(states([null, doubted, cell("confirmed", "Kochi", false)])[2]).toBe("confirmed");
    expect(states([null, doubted, cell("confirmed", "Perth", true)])[2]).toBe("confirmed");
  });
});

describe("pickRows", () => {
  it("asks for three answers that aren't all the same", () => {
    const r = (known: string, input = known) => ({ input, known, also: [] });
    expect(pickRows([r("a"), r("b")])).toBe("Fill in 1 more answer you know.");
    expect(pickRows([r("India", "1"), r("india", "2"), r("India", "3")])).toMatch(/all the same/);
    expect(pickRows([r("India", "1"), r("India", "2"), r("Japan", "3")])).toMatchObject([{ input: "1" }, { input: "3" }, { input: "2" }]);
  });
});

it("says quotes the sentence that states the value", () => {
  expect(says({ a: "One. Kyoto is in Japan. Two." }, "Japan")).toBe("Kyoto is in Japan.");
  expect(says({ query: "Japan" }, "Japan")).toBeNull();
});
