import { describe, expect, it, vi } from "vitest";
import { Merit, pickRows, says, settleRow } from "../lib/merit";
import { understand, type Raw } from "../lib/reply";
import type { Table } from "../lib/table";
import { Stopped } from "../lib/stopped";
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
const wiki = (c: string) => ok({ title: c, description: c === "Bangalore" ? "Capital of Karnataka, India" : `City in ${COUNTRY[c]}` });

describe("examineColumn", () => {
  it("seats services, drops the wrong one early, and keeps a winner and backup", async () => {
    const { merit, calls } = setup({ geo: good, atlas: good, liar: (c) => ok({ country: c === "Lyon" ? "Monaco" : COUNTRY[c] }), chat: () => ok({ text: "hello" }) });
    const result = await merit.examineColumn(table, 1);
    expect([result.winner?.ask.service, result.backup?.ask.service].sort()).toEqual(["atlas", "geo"]);
    expect(result.winner?.proven).toBe(3);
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
  it("asks about every exam row before letting a service pass", async () => {
    const four: Table = { columns: table.columns, rows: [...table.rows.slice(0, 3), ["Nairobi", "Kenya"], ["Bangalore", ""]] };
    const { merit } = setup({ geo: (c) => (c === "Nairobi" ? ok({ results: [{ country: "Uganda" }] }) : good(c)) });
    expect((await merit.examineColumn(four, 1)).trials[0]).toMatchObject({ verdict: "wrong", why: "Said Uganda for Nairobi. You said Kenya." });
  });
  it("lets every free service sit", async () => {
    const ids = ["a", "b", "c", "d", "e", "f"];
    const { merit } = setup(Object.fromEntries(ids.map((id) => [id, good])));
    expect((await merit.examineColumn(table, 1)).trials.map((t) => t.service).sort()).toEqual(ids);
  });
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
    expect(await merit.fillCell(table, 1, "Nairobi", result)).toMatchObject({ value: "Kenya", state: "single" });
    const saved = { ...result, winner: { ...result.winner!, ask: way("rich", true) }, backup: null };
    expect(await merit.fillCell(table, 1, "Nairobi", saved)).toMatchObject({ value: "", state: "blank", why: "rich costs credits, so it needs your own Produck key." });
    expect(new Set(asked)).toEqual(new Set(["mixed:free"]));
  });
  it("says so when only paid services offer the answer", async () => {
    const only = new Merit({ freeOnly: true, ports: { find: async (job) => (job.purpose === "answer" ? [service("rich", true)] : []), ask: async () => { throw new Error("must not be called"); } } });
    expect((await only.examineColumn(table, 1)).why).toBe("Only services that cost credits offer this. Use your own Produck key to try them.");
  });
  it("keeps the confirming services with the result, free ones first", async () => {
    const { merit } = setup({ geo: good, rich: (c) => ok({ title: c, country: COUNTRY[c] }), wiki }, { answer: ["geo"], confirm: ["rich", "wiki"], paid: ["rich"] });
    expect((await merit.examineColumn(table, 1)).confirm?.map((c) => c.ask.service)).toEqual(["wiki", "rich"]);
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

describe("a second source", () => {
  const kochi: Table = { columns: table.columns, rows: [...table.rows.slice(0, 3), ["Kochi", ""], ["Nairobi", ""]] };
  const geo = (c: string) => ok({ results: [{ country: c === "Kochi" ? "Japan" : COUNTRY[c] }] });
  const says = (c: string) => ok({ title: c, description: c === "Kochi" ? "Metropolis in Kerala, India" : `City in ${COUNTRY[c]}` });
  const fill = async (world: World, input: string, options: Parameters<typeof setup>[1] = {}, row: Parameters<Merit["fillCell"]>[4] = {}) => {
    const { merit, calls } = setup(world, options);
    const result = await merit.examineColumn(kochi, 1);
    return { cell: await merit.fillCell(kochi, 1, input, result, row), result, calls };
  };
  it("confirms by answering the same, from the place it proved on the known rows", async () => {
    const { cell, result } = await fill({ geo, wiki: says }, "Nairobi", { answer: ["geo"], confirm: ["wiki"] });
    expect(cell).toMatchObject({ value: "Kenya", state: "confirmed", why: "wiki says the same.", check: { name: "wiki", words: "City in Kenya", agrees: true } });
    expect(result.confirm).toMatchObject([{ ask: { service: "wiki" }, place: { path: ["description"] } }]);
  });
  it("puts the answer in doubt by answering something else", async () => {
    const { cell } = await fill({ geo, wiki: says }, "Kochi", { answer: ["geo"], confirm: ["wiki"] });
    expect(cell).toMatchObject({ value: "Japan", state: "doubted", why: "wiki says India.", check: { agrees: false, answer: "India" } });
  });
  it("puts the answer in doubt when the name means several things", async () => {
    const many = (c: string) => (c === "Kochi" ? ok({ type: "disambiguation", description: "Topics referred to by the same term" }) : says(c));
    expect((await fill({ geo, wiki: many }, "Kochi", { answer: ["geo"], confirm: ["wiki"] })).cell).toMatchObject({ state: "doubted", why: "There are several things called Kochi, says wiki." });
  });
  it("doesn't count when it never proved itself, however often it mentions the answer", async () => {
    const chat = (c: string) => ok({ results: [{ text: `${c} opened a shop in ${COUNTRY[c] ?? "Japan"}` }] });
    const { cell, result } = await fill({ geo, chat }, "Nairobi", { answer: ["geo"], confirm: ["chat"] });
    expect(cell).toMatchObject({ value: "Kenya", state: "single", why: "No second source answers this." });
    expect(result.confirm).toEqual([]);
  });
  it("leaves two services that passed and disagree in doubt, whatever anyone else says", async () => {
    const other = (c: string) => ok({ land: c === "Kochi" ? "India" : COUNTRY[c] });
    const { cell } = await fill({ geo, other, wiki: () => ok({ description: "City in Japan" }) }, "Kochi", { answer: ["geo", "other"], confirm: ["wiki"] });
    expect(cell.state).toBe("doubted");
    expect(cell.why).toMatch(/says (India|Japan)\.$/);
  });
  it("is one source when both quote the same page", async () => {
    const page = (id: string) => (c: string) => ok({ results: [{ url: `https://www.x.org/${c}?via=${id}`, country: geo(c).body && (geo(c).body as { results: { country: string }[] }).results[0]!.country }] });
    const { cell } = await fill({ a: page("a"), b: page("b") }, "Nairobi", { answer: ["a", "b"] });
    expect(cell).toMatchObject({ value: "Kenya", state: "single", why: expect.stringContaining("same page") });
  });
  it("never makes a cell surer than the cell it came from", async () => {
    const world = { geo, wiki: says };
    const from = { answer: ["geo"], confirm: ["wiki"] };
    expect((await fill(world, "Nairobi", from, { parent: { state: "single", name: "Headquarters city" } })).cell).toMatchObject({ state: "single", why: expect.stringContaining("Only as sure as Headquarters city") });
    expect((await fill(world, "Nairobi", from, { parent: { state: "doubted", name: "Headquarters city" } })).cell.state).toBe("doubted");
    expect((await fill(world, "Nairobi", from, { parent: { state: "confirmed", name: "Headquarters city" } })).cell.state).toBe("confirmed");
  });
});

describe("a service that reads pages", () => {
  const pages: Service = { id: "pages", name: "Pages", asks: [{ service: "pages", name: "Pages", paid: false, sig: "", template: { route_id: "pages:get:/{title}", path_params: { title: "{input_}" } } }] };
  const firms: Table = { columns: [{ name: "Company", from: 0 }, { name: "Headquarters", from: 0 }], rows: [["Spotify", "Stockholm"], ["Canva", "Sydney"], ["Shopify", "Ottawa"], ["Apple", ""]] };
  const HQ: Record<string, string> = { Spotify: "Stockholm, Sweden", Canva: "Sydney, Australia", Shopify: "Ottawa, Canada", "Apple (company)": "Cupertino, California" };
  const read = (input: string) => ok(input === "Apple" ? { facts: { Family: "Rosaceae" } } : { facts: { Headquarters: HQ[input] } });
  const on = (ask: Ports["ask"], more: Partial<ConstructorParameters<typeof Merit>[0]> = {}) => new Merit({ ports: { find: async (job) => (job.purpose === "answer" ? [pages] : []), ask }, ...more });
  it("tries the name with its kind when the plain name isn't it", async () => {
    const asked: string[] = [];
    const merit = on(async (_, input) => { asked.push(input); return understand(read(input), 1); });
    const cell = await merit.fillCell(firms, 1, "Apple", await merit.examineColumn(firms, 1));
    expect(cell).toMatchObject({ value: "Cupertino", source: { sent: { path_params: { title: "Apple_(company)" } } } });
    expect(asked.filter((i) => i.startsWith("Apple"))).toEqual(["Apple", "Apple (company)"]);
  });
  it("waits as long as a free service asks, then carries on, and stops at once when told to", async () => {
    vi.useFakeTimers();
    try {
      let asked = 0;
      const lines: string[] = [];
      const limited = on(async (_, input) => { asked++; return asked === 2 ? understand({ status: 429, wait: 13 }, 1) : understand(read(input), 1); }, { log: (l) => lines.push(l.note) });
      const job = limited.examineColumn(firms, 1);
      await vi.advanceTimersByTimeAsync(12_900);
      expect(asked).toBe(2);
      await vi.advanceTimersByTimeAsync(5000);
      expect((await job).winner?.ask.service).toBe("pages");
      expect(lines).toContain("asked us to wait 13 s");
      const stop = new AbortController();
      const stopped = on(async () => understand({ status: 429, wait: 13 }, 1), { signal: stop.signal }).examineColumn(firms, 1);
      const ended = expect(stopped).rejects.toThrow();
      await vi.advanceTimersByTimeAsync(100);
      stop.abort();
      await ended;
    } finally {
      vi.useRealTimers();
    }
  });
  it("doesn't tire a page service with questions it already failed", async () => {
    const asked: string[] = [];
    const two: Service = { ...pages, asks: [pages.asks[0]!, { ...pages.asks[0]!, template: { route_id: "pages:get:/short/{title}", path_params: { title: "{input_}" } } }] };
    two.asks[0] = { ...two.asks[0]!, template: { route_id: "pages:get:/html/{title}", path_params: { title: "{input_}" } } };
    const merit = new Merit({ ports: { find: async (job) => (job.purpose === "answer" ? [two] : []), ask: async (ask, input) => { asked.push(`${ask.template.route_id} ${input}`); return understand(ok({ facts: { Kind: "Firm" } }), 1); } } });
    expect((await merit.examineColumn(firms, 1)).winner).toBeNull();
    expect(asked).toEqual(["pages:get:/html/{title} Spotify", "pages:get:/html/{title} Canva"]);
  });
  it("still reads the whole page when only the short one failed", async () => {
    const way = (path: string) => ({ ...pages.asks[0]!, template: { route_id: `pages:get:/${path}/{title}`, path_params: { title: "{input_}" } } });
    const merit = new Merit({ ports: { find: async (job) => (job.purpose === "answer" ? [{ ...pages, asks: [way("short"), way("html")] }] : []), ask: async (ask, input) => understand(ask.template.route_id.includes("html") ? read(input) : ok({ title: input }), 1) } });
    expect((await merit.examineColumn(firms, 1)).winner?.ask.template.route_id).toBe("pages:get:/html/{title}");
  });
  it("shows an answer before the second opinion is in", async () => {
    let open = () => {};
    const gate = new Promise<void>((done) => (open = done));
    let slow = false;
    const merit = new Merit({ ports: { find: async (job) => [service(job.purpose === "answer" ? "geo" : "wiki")], ask: async (ask, input) => { if (slow && ask.service === "wiki") await gate; return understand(ask.service === "geo" ? good(input) : wiki(input), 1); } } });
    const result = await merit.examineColumn(table, 1);
    slow = true;
    const early: Cell[] = [];
    const job = merit.fillCell(table, 1, "Nairobi", result, { first: (cell) => { early.push(cell); open(); } });
    expect(await job).toMatchObject({ value: "Kenya", state: "confirmed" });
    expect(early).toMatchObject([{ value: "Kenya", state: "single", why: "Asking a second source…" }]);
  });
  it("takes a page of meanings for no answer", async () => {
    const merit = on(async (_, input) => understand(input.startsWith("Apple") ? ok({ type: "disambiguation", facts: { Headquarters: "Apple" } }) : read(input), 1));
    expect(await merit.fillCell(firms, 1, "Apple", await merit.examineColumn(firms, 1))).toMatchObject({ value: "", state: "blank", why: "Pages lists several things called “Apple”." });
  });
  it("says a service was busy, not wrong, when one of its routes couldn't be asked", async () => {
    const two: Service = { ...pages, asks: [pages.asks[0]!, { ...pages.asks[0]!, template: { route_id: "pages:get:/full/{title}", path_params: { title: "{input_}" } } }] };
    const merit = new Merit({ retryWaitMs: 0, ports: { find: async (job) => (job.purpose === "answer" ? [two] : []), ask: async (ask) => understand(ask.template.route_id.includes("full") ? { status: 500 } : ok({}), 1) } });
    expect((await merit.examineColumn(firms, 1)).trials[0]).toMatchObject({ verdict: "unavailable", why: "Pages answered 500." });
  });
  it("prefers a service found for the question itself over a general one", async () => {
    const general = { ...service("fast") }, exact = { ...service("exact"), fits: true };
    const merit = new Merit({ ports: { find: async (job) => (job.purpose === "answer" ? [general, exact] : []), ask: async (ask, input) => understand(good(input), ask.service === "fast" ? 1 : 900) } });
    expect(await merit.examineColumn(table, 1)).toMatchObject({ winner: { ask: { service: "exact" } }, backup: { ask: { service: "fast" } } });
  });
  it("doesn't wait for a service that asks for hours", async () => {
    let asked = 0;
    const merit = on(async () => { asked++; return understand({ status: 429, wait: 28_477 }, 1); });
    expect(await merit.examineColumn(firms, 1)).toMatchObject({ winner: null, trials: [{ verdict: "unavailable", why: "Pages asked us to wait 8 h." }] });
    expect(asked).toBe(1);
  }, 1000);
  it("asks one thing at a time after the service asked us to slow down", async () => {
    let now = 0, most = 0, first = true;
    const merit = on(async (_, input) => {
      now++; most = Math.max(most, now);
      await new Promise((done) => setTimeout(done, 5));
      now--;
      if (input === "Spotify" && first) { first = false; return understand({ status: 429, wait: 1 }, 1); }
      return understand(read(input), 1);
    }, { retryWaitMs: 0 });
    const result = await merit.examineColumn(firms, 1);
    most = 0;
    await Promise.all(["Spotify", "Canva", "Shopify", "Apple", "A", "B", "C"].map((i) => merit.fillCell(firms, 1, i, result)));
    expect(most).toBe(1);
  });
});

describe("a call that is lost", () => {
  const ports = (lost: (id: string, input: string) => void): Ports => ({ find: async (job) => (job.purpose === "answer" ? [service("weak"), service("geo")] : []), ask: async (ask, input) => { lost(ask.service, input); return understand(good(input), 1); } });
  it("counts against one service, not the column", async () => {
    const merit = new Merit({ ports: ports((id, input) => { if (id === "weak" && input === "Osaka") throw new Error("Produck did not answer in time."); }), retryWaitMs: 0 });
    const result = await merit.examineColumn(table, 1);
    expect(result.winner?.ask.service).toBe("geo");
    expect(result.trials.find((t) => t.service === "weak")).toMatchObject({ verdict: "unavailable", why: "weak took too long." });
  });
  it("still lets a limit stop everything, also while confirming", async () => {
    const merit = new Merit({ ports: ports(() => { throw new Stopped("Limit reached."); }), retryWaitMs: 0 });
    await expect(merit.examineColumn(table, 1)).rejects.toThrow("Limit reached.");
    let used = false;
    const late = new Merit({ retryWaitMs: 0, ports: { find: async (job) => [service(job.purpose === "answer" ? "geo" : "wiki")], ask: async (ask, input) => { if (ask.service === "wiki" && used) throw new Stopped("Limit reached."); return understand(ask.service === "geo" ? good(input) : wiki(input), 1); } } });
    const result = await late.examineColumn(table, 1);
    used = true;
    await expect(late.fillCell(table, 1, "Nairobi", result)).rejects.toThrow("Limit reached.");
  });
});

describe("fillCell", () => {
  it("shows where an answer came from and who backs it", async () => {
    const { merit } = setup({ geo: good, wiki }, { answer: ["geo"], confirm: ["wiki"] });
    const result = await merit.examineColumn(table, 1);
    expect(await merit.fillCell(table, 1, "Nairobi", result)).toMatchObject({ value: "Kenya", state: "confirmed", source: { name: "geo", where: "results.0.country" }, check: { name: "wiki", words: "City in Kenya" } });
    expect(await merit.fillCell(table, 1, "Bangalore", result)).toMatchObject({ value: "Pakistan", state: "doubted", why: "wiki says India." });
  });
  it("uses the backup as the second opinion and shows a disagreement", async () => {
    const { merit } = setup({ geo: good, atlas: (c) => (c === "Bangalore" ? ok({ results: [{ country: "India" }] }) : good(c)) });
    const result = await merit.examineColumn(table, 1);
    const cell = await merit.fillCell(table, 1, "Bangalore", result);
    expect(cell.state).toBe("doubted");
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
  it("can be backed up by a search that proved itself on the same rows", async () => {
    const world: World = { asker: (c) => written(COUNTRY[c]!, `${c} facts`), web: (c) => ok({ results: [{ title: `About ${c}` }], country: COUNTRY[c] }) };
    const { merit } = asker(["asker", "web"], world);
    const result = await merit.examineColumn(table, 1);
    expect(await merit.fillCell(table, 1, "Nairobi", result)).toMatchObject({ value: "Kenya", state: "confirmed" });
  });
});

describe("a column fed by another column", () => {
  const origin = (words: string) => ({ service: "cards", name: "Cards", sent: { route_id: "c" }, words, where: "x", ms: 1 });
  const geo = (c: string) => {
    if (c === "San Mateo") return ok({ results: [{ country: "Philippines" }] });
    if (c === "San Mateo, California") return ok({ results: [{ name: "San Mateo", admin1: "California", country: "United States" }] });
    return good(c);
  };
  it("asks again with the source's own words when the bare name means somewhere else", async () => {
    const { merit } = setup({ geo });
    const result = await merit.examineColumn(table, 1);
    const cell = await merit.fillCell(table, 1, "San Mateo", result, { origin: origin("Headquarters: San Mateo, California, United States") });
    expect(cell).toMatchObject({ value: "United States", state: "confirmed" });
    expect(cell.why).toBe("“San Mateo” alone gave Philippines. Asked again as “San Mateo, California”, because Cards wrote “San Mateo, California, United States”.");
  });
  it("gains nothing from an answer that was already in the question", async () => {
    const { merit } = setup({ geo: (c) => (c === "San Mateo" ? ok({ results: [{ country: "Philippines" }] }) : c === "San Mateo, United States" ? ok({ results: [{ name: "San Mateo", country: "United States" }] }) : good(c)) });
    const cell = await merit.fillCell(table, 1, "San Mateo", await merit.examineColumn(table, 1), { origin: origin("San Mateo, United States") });
    expect(cell).toMatchObject({ value: "United States", state: "single" });
  });
  it("is one source when the same service said both", async () => {
    const { merit } = setup({ geo });
    const cell = await merit.fillCell(table, 1, "Nairobi", await merit.examineColumn(table, 1), { origin: { ...origin("Nairobi, Kenya"), service: "geo" } });
    expect(cell).toMatchObject({ value: "Kenya", state: "single" });
  });
  const twoTowns = (state: string) => (c: string) => (c === "San Mateo" ? ok({ results: [{ country: "Philippines" }] }) : c === "San Mateo, California" ? ok({ results: [{ name: "San Mateo", admin1: state, country: "United States" }] }) : good(c));
  const article = (c: string) => ok({ title: c, description: c.startsWith("San Mateo") ? "City in California, United States" : `City in ${COUNTRY[c]}` });
  const fromHq = { origin: origin("San Mateo, California") };
  it("trusts the fuller name when the reply is about that very place and someone else agrees", async () => {
    const { merit } = setup({ geo: twoTowns("California"), article }, { answer: ["geo"], confirm: ["article"] });
    const cell = await merit.fillCell(table, 1, "San Mateo", await merit.examineColumn(table, 1), fromHq);
    expect(cell).toMatchObject({ value: "United States", state: "confirmed", check: { name: "article" } });
    expect(cell.why).toMatch(/^“San Mateo” alone gave Philippines\. Asked again as “San Mateo, California”/);
  });
  it("stays one source when the reply to the fuller name isn't about that place", async () => {
    const { merit } = setup({ geo: twoTowns("Oregon"), article }, { answer: ["geo"], confirm: ["article"] });
    expect((await merit.fillCell(table, 1, "San Mateo", await merit.examineColumn(table, 1), fromHq)).state).toBe("single");
  });
  it("doesn't show an answer that the row's own source contradicts", async () => {
    const { merit } = setup({ geo: good, wiki: () => ok({ x: "Bangalore Town is in Pakistan." }) }, { answer: ["geo"], confirm: ["wiki"] });
    const result = await merit.examineColumn(table, 1);
    expect(await merit.fillCell(table, 1, "Bangalore", result, { origin: origin("Headquarters: Bangalore, Karnataka, India") })).toMatchObject({ value: "", state: "blank", rejected: "Pakistan", why: "geo said Pakistan, but Cards wrote “Bangalore, Karnataka, India”." });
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
    expect((await merit.fillCell(table, 1, "San Mateo", result)).state).toBe("single");
  });
});

describe("settleRow", () => {
  const cell = (state: Cell["state"], input: string, body: boolean): Cell => ({
    value: "x", state, why: "", source: { service: "geo", name: "geo", sent: { route_id: "g", query: { name: input } }, words: "", where: "", ms: 1 },
    check: { service: "w", name: "w", sent: body ? { route_id: "w", body: { query: "q" } } : { route_id: "w", query: { q: "q" } }, words: "", ms: 1, agrees: true, answer: "x" },
  });
  it("doubts an answer from the same reply as a doubted one, unless someone else confirmed it", () => {
    const doubted = { ...cell("doubted", "Kochi", false), check: null };
    const states = (cells: (Cell | null)[]) => settleRow(cells, ["City", "Country", "Time zone"]).map((c) => c?.state);
    expect(states([null, doubted, cell("single", "Kochi", true)])).toEqual([undefined, "doubted", "doubted"]);
    expect(states([null, doubted, cell("confirmed", "Kochi", false)])[2]).toBe("confirmed");
    expect(states([null, doubted, cell("single", "Perth", true)])[2]).toBe("single");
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
