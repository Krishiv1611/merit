import { describe, expect, it, vi } from "vitest";
import { understand, type Raw } from "../lib/reply";
import { Sheet, Stopped } from "../lib/sheet";
import type { Table } from "../lib/table";
import type { Ports } from "../lib/types";

const COUNTRY: Record<string, string> = { Jaipur: "India", Osaka: "Japan", Lyon: "France", Nairobi: "Kenya", Quito: "Ecuador" };
const HOME: Record<string, string> = { A: "Jaipur", B: "Osaka", C: "Lyon", D: "Nairobi", E: "Quito" };
const ok = (body: unknown): Raw => ({ status: 200, body });
const world: Record<string, (i: string) => Raw> = {
  geo: (i) => ok({ country: COUNTRY[i] }), atlas: (i) => ok({ land: COUNTRY[i] }), hq: (i) => ok({ city: HOME[i] }),
  wiki: (i) => ok({ title: i, description: `Place in ${COUNTRY[i] ?? HOME[i]}` }),
};
const ports = (over: Partial<Ports> = {}): Ports => ({
  find: async (job) => (job.purpose === "confirm" ? ["wiki"] : job.column === "City" ? ["hq"] : ["geo", "atlas"]).map((id) => ({ id, name: id, asks: [{ service: id, name: id, paid: false, sig: "", template: { route_id: id, query: { q: "{input}" } } }] })),
  ask: async (ask, input) => understand(world[ask.service]!(input), 1),
  ...over,
});
const list = (): Table => ({ columns: [{ name: "Company", from: 0 }, { name: "City", from: 0 }, { name: "Country", from: 1 }], rows: [["A", "Jaipur", "India"], ["B", "Osaka", "Japan"], ["C", "Lyon", "France"], ["D", "", ""]] });
const start = (over?: Partial<Ports>) => { const s = new Sheet(ports(over)); s.usePaid(true); s.load(list()); return s; };

describe("Sheet", () => {
  it("fills a column and then the column fed by it", async () => {
    const s = start();
    await s.run();
    expect([s.value(3, 1), s.value(3, 2)]).toEqual(["Nairobi", "Kenya"]);
    expect(s.state).toMatchObject({ running: false, error: null });
    expect(s.state.waiting.size).toBe(0);
  });
  it("uses the same winners for a new row, without another exam", async () => {
    let finds = 0;
    const s = start({ find: async (job) => { if (job.purpose === "answer") finds++; return ports().find(job); } });
    await s.run();
    s.addRow("E");
    await s.run();
    expect([s.value(4, 1), s.value(4, 2)]).toEqual(["Quito", "Ecuador"]);
    expect(finds).toBe(2);
  });
  it("takes a winner out, refills from another service, and can bring it back", async () => {
    const s = start();
    await s.run();
    const first = s.state.results[2]!.winner!.ask.service;
    s.takeOut(2);
    expect(s.state.cells[3]![2]).toBeNull();
    await expect.poll(() => s.state.running).toBe(false);
    expect(s.value(3, 2)).toBe("Kenya");
    expect(s.state.cells[3]![2]!.source!.service).not.toBe(first);
    s.bringBack(2);
    await expect.poll(() => s.state.running).toBe(false);
    expect(s.state.without[2]).toEqual([]);
  });
  it("lets the only service that passes be taken out, and says why the column is blank", async () => {
    const s = start();
    await s.run();
    s.takeOut(1);
    await expect.poll(() => s.state.running).toBe(false);
    expect(s.value(3, 1)).toBe("");
    expect(s.state.results[1]).toMatchObject({ winner: null, why: "No other service got your rows right, so this column is blank." });
    s.bringBack(1);
    await expect.poll(() => s.state.running).toBe(false);
    expect(s.value(3, 1)).toBe("Nairobi");
  });
  it("asks paid services only once the visitor's own key is in use", async () => {
    const one = (id: string, paid: boolean) => ({ id, name: id, asks: [{ service: id, name: id, paid, sig: "", template: { route_id: id, query: { q: "{input}" } } }] });
    const paid: string[] = [];
    const s = new Sheet({ find: async (job) => (job.purpose === "confirm" ? [] : [one("atlas", true)]), ask: async (ask, input) => { if (ask.paid) paid.push(input); return understand(world[ask.service]!(input), 1); } });
    s.load({ columns: [{ name: "City", from: 0 }, { name: "Country", from: 0 }], rows: [["Jaipur", "India"], ["Osaka", "Japan"], ["Lyon", "France"], ["Nairobi", ""]] });
    await s.run();
    expect([s.value(3, 1), paid.length]).toEqual(["", 0]);
    s.usePaid(true);
    await s.run();
    expect(s.value(3, 1)).toBe("Kenya");
    s.usePaid(false);
    const before = paid.length;
    s.addRow("Quito");
    await s.run();
    expect([s.value(4, 1), paid.length]).toEqual(["", before]);
  });
  it("fills cells while a backup is still being tested, then shows the backup", async () => {
    let open = () => {};
    const gate = new Promise<void>((done) => (open = done));
    const one = (id: string, paid: boolean) => ({ id, name: id, asks: [{ service: id, name: id, paid, sig: "", template: { route_id: id, query: { q: "{input}" } } }] });
    const s = start({
      find: async (job) => (job.purpose === "confirm" ? [] : [one("geo", false), one("atlas", true)]),
      ask: async (ask, input) => { if (ask.paid) await gate; return understand(world[ask.service]!(input), 1); },
    });
    s.load({ columns: [{ name: "City", from: 0 }, { name: "Country", from: 0 }], rows: [["Jaipur", "India"], ["Osaka", "Japan"], ["Lyon", "France"], ["Nairobi", ""]] });
    const done = s.run();
    await expect.poll(() => s.value(3, 1)).toBe("Kenya");
    expect(s.state.results[1]).toMatchObject({ winner: { ask: { service: "geo" } }, backup: null });
    expect(s.state.running).toBe(true);
    open();
    await done;
    expect(s.state).toMatchObject({ running: false, error: null });
    expect(s.state.results[1]!.backup!.ask.service).toBe("atlas");
    expect(s.state.trials[1]).toHaveLength(2);
  });
  it("keeps a free answer when the paid limit stops the search for a backup", async () => {
    const one = (id: string, paid: boolean) => ({ id, name: id, asks: [{ service: id, name: id, paid, sig: "", template: { route_id: id, query: { q: "{input}" } } }] });
    const s = start({
      find: async (job) => (job.purpose === "confirm" ? [] : [one("geo", false), one("atlas", true)]),
      ask: async (ask, input) => { if (ask.paid) throw new Stopped("Limit reached."); return understand(world[ask.service]!(input), 1); },
    });
    s.load({ columns: [{ name: "City", from: 0 }, { name: "Country", from: 0 }], rows: [["Jaipur", "India"], ["Osaka", "Japan"], ["Lyon", "France"], ["Nairobi", ""]] });
    await s.run();
    expect(s.value(3, 1)).toBe("Kenya");
    expect(s.state).toMatchObject({ running: false, error: null });
  });
  it("keeps a free answer, unconfirmed, when the paid limit stops the second source", async () => {
    const one = (id: string, paid: boolean) => ({ id, name: id, asks: [{ service: id, name: id, paid, sig: "", template: { route_id: id, query: { q: "{input}" } } }] });
    const s = start({
      find: async (job) => [job.purpose === "confirm" ? one("web", true) : one("geo", false)],
      ask: async (ask, input) => { if (ask.paid) throw new Stopped("Limit reached."); return understand(world[ask.service]!(input), 1); },
    });
    s.load({ columns: [{ name: "City", from: 0 }, { name: "Country", from: 0 }], rows: [["Jaipur", "India"], ["Osaka", "Japan"], ["Lyon", "France"], ["Nairobi", ""], ["Quito", ""]] });
    await s.run();
    expect([s.state.cells[3]![1], s.state.cells[4]![1]]).toMatchObject([{ value: "Kenya", state: "single" }, { value: "Ecuador", state: "single" }]);
    expect(s.state).toMatchObject({ running: false, error: null });
  });
  it("clears what was looked up from a cell when that cell changes, and keeps typed answers", async () => {
    const s = start();
    await s.run();
    s.type(3, 1, "Quito");
    expect([s.value(3, 1), s.value(3, 2)]).toEqual(["Quito", ""]);
    expect(s.value(0, 2)).toBe("India");
  });
  it("stops with the message when a limit is reached, and keeps the list", async () => {
    const s = start({ ask: async () => { throw new Stopped("Limit reached."); } });
    await s.run();
    expect(s.state).toMatchObject({ running: false, error: "Limit reached." });
    expect(s.state.waiting.size).toBe(0);
    expect(s.value(0, 1)).toBe("Jaipur");
  });
  it("still fills free columns while paid services are refused", async () => {
    vi.useFakeTimers();
    try {
      const one = (id: string, paid: boolean) => [{ id, name: id, asks: [{ service: id, name: id, paid, sig: "", template: { route_id: id, query: { q: "{input}" } } }] }];
      const s = start({
        find: async (job) => (job.purpose === "confirm" ? [] : job.column === "City" ? one("hq", true) : one("geo", false)),
        ask: async (ask, input) => understand(ask.paid ? { error: "out_of_credits" } : world.geo!(input), 1),
      });
      s.load({ columns: [{ name: "Town", from: 0 }, { name: "City", from: 0 }, { name: "Country", from: 0 }], rows: [["Jaipur", "a", "India"], ["Osaka", "b", "Japan"], ["Lyon", "c", "France"], ["Nairobi", "", ""]] });
      const done = s.run();
      await vi.advanceTimersByTimeAsync(60_000);
      await done;
      expect(s.value(3, 2)).toBe("Kenya");
      expect(s.state.cells[3]![1]).toMatchObject({ state: "blank", why: expect.stringContaining("Produck is refusing its paid services right now.") });
      expect(s.state.error).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });
  it("puts an answer in its cell before the second opinion is in", async () => {
    let open = () => {};
    const gate = new Promise<void>((done) => (open = done));
    const s = start({ ask: async (ask, input) => { if (ask.service === "wiki" && input === "D") await gate; return understand(ask.service === "wiki" && input === "D" ? ok({ title: "D", description: "Company in Nairobi" }) : world[ask.service]!(input), 1); } });
    const done = s.run();
    await expect.poll(() => s.state.cells[3]![1]).toMatchObject({ value: "Nairobi", state: "single" });
    expect(s.state.waiting.has("3:1")).toBe(false);
    open();
    await done;
    expect(s.state.cells[3]![1]).toMatchObject({ value: "Nairobi", state: "confirmed" });
  });
  it("tries the winner on something new without searching again or adding a row", async () => {
    let finds = 0;
    const asked: string[] = [];
    const s = start({ find: async (job) => { finds++; return ports().find(job); }, ask: async (ask, input) => { asked.push(`${ask.service}:${input}`); return understand(world[ask.service]!(input), 1); } });
    await s.run();
    const before = [finds, s.state.table.rows.length];
    asked.length = 0;
    expect(await s.tryOne(1, "E")).toMatchObject({ value: "Quito", source: { name: "hq" } });
    expect([finds, s.state.table.rows.length]).toEqual(before);
    expect(asked.filter((a) => a.endsWith(":E")).length).toBeLessThanOrEqual(2);
    expect((await s.tryOne(1, "Nowhere")).value).toBe("");
  });
  it("drops an answer for a cell that changed meanwhile", async () => {
    let open = () => {};
    const gate = new Promise<void>((done) => (open = done));
    const s = start({ ask: async (ask, input) => { if (["geo", "atlas"].includes(ask.service) && input === "Nairobi") await gate; return understand(world[ask.service]!(input), 1); } });
    const done = s.run();
    await expect.poll(() => s.value(3, 1)).toBe("Nairobi");
    s.type(3, 1, "Quito");
    open();
    await done;
    expect(s.value(3, 1)).toBe("Quito");
    expect(s.value(3, 2)).not.toBe("Kenya");
    expect(s.state.waiting.size).toBe(0);
  });
  it("says what is missing instead of guessing when there are too few answers", async () => {
    const s = start();
    s.load({ ...list(), rows: [["A", "Jaipur", ""], ["D", "", ""]] });
    await s.run();
    expect(s.state.cells[1]![1]).toMatchObject({ state: "blank", why: "Fill in 2 more answers you know." });
  });
  it("moves notes with their rows when a row is removed", () => {
    const s = start();
    s.load({ ...list(), also: { "2:1": ["Lyons"] } });
    s.removeRow(0);
    expect(s.state.table.also).toEqual({ "1:1": ["Lyons"] });
  });
});
