import { createHmac } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as ask } from "../app/api/ask/route";
import { GET as health } from "../app/api/health/route";
import { findServices, isOurs, signAsk, signResult } from "../server/find";
import { ownKey } from "../server/http";
import { overLimit } from "../server/limit";

const post = (body: unknown, headers: Record<string, string> = {}) => new Request("https://merit.test/api", { method: "POST", headers: { "x-forwarded-for": "1.2.3.4", ...headers }, body: JSON.stringify(body) });
const answers = (result: unknown) => vi.fn(async (_url: string, _init: RequestInit) => Response.json({ result }));

beforeEach(() => {
  vi.stubEnv("PRODUCK_API_KEY", "test-key-1234");
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe("signed requests", () => {
  const good = () => signAsk({ service: "geo", name: "Geo", paid: false, template: { route_id: "geo:get:/x", query: { name: "{input}" } } });
  it("accepts what we planned and nothing changed since", () => {
    expect(isOurs(good())).toBe(true);
    expect(isOurs({ ...good(), template: { route_id: "stripe:post:/v1/refunds" } })).toBe(false);
    expect(isOurs({ ...good(), paid: true })).toBe(false);
    expect(isOurs({ ...good(), sig: "" })).toBe(false);
  });
  it("signs everything a saved list may ask again", () => {
    const loose = { ...good(), sig: "" };
    const pass = { ask: loose, rules: [], proven: 1, ms: 1, want: "x", of: "y", gives: "text" as const };
    const signed = signResult({ searches: [], services: [], trials: [], winner: pass, backup: null, why: "", confirm: [{ ask: loose, place: { path: ["d"] } }] });
    expect([signed.winner!.ask, ...signed.confirm!.map((c) => c.ask)].map(isOurs)).toEqual([true, true]);
    expect(signed.backup).toBeNull();
  });
  it("refuses an unsigned route before calling anything", async () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    expect((await ask(post({ ask: { service: "x", template: { route_id: "x" }, sig: "no" }, input: "a" }))).status).toBe(400);
    expect(fetch).not.toHaveBeenCalled();
  });
  it("cannot call a paid route as if it were free", async () => {
    vi.stubGlobal("fetch", vi.fn());
    const paid = signAsk({ ...good(), paid: true });
    expect((await ask(post({ ask: { ...paid, paid: false }, input: "a" }))).status).toBe(400);
  });
});

it("sees the answer-shape field on a route with many fields, but only when looking for answers", async () => {
  const many = Object.fromEntries(Array.from({ length: 40 }, (_, i) => [`extra${i}`, { type: "string" }]));
  const properties = { ...many, outputSchema: { anyOf: [{ type: "object" }] }, query: { type: "string" } };
  const produck = {
    search: async (_: string, o: { provider?: string }) => (o.provider ? { candidates: [{ routeId: "s:post:/search", method: "POST", path: "/search", auth_status: "instant" }] } : { providers: [{ id: "s", name: "S" }] }),
    getRoute: async () => ({ schema: { requestBody: { content: { "application/json": { schema: { required: ["query"], properties } } } } } }),
  };
  // Runs the code we send, the way Produck does.
  vi.stubGlobal("fetch", vi.fn(async (_: string, init: RequestInit) => {
    const { code } = JSON.parse(String(init.body)).params.arguments;
    return Response.json({ result: { structuredContent: { result: await new Function("produck", `return (${code})()`)(produck) } } });
  }));
  const job = { column: "Headquarters city", from: "Company", inputs: ["Linear"] };
  expect((await findServices({ ...job, purpose: "answer" }))[0]!.asks[0]!.template.body).toHaveProperty("outputSchema");
  expect((await findServices({ ...job, purpose: "confirm" }))[0]!.asks[0]!.template.body).not.toHaveProperty("outputSchema");
});

it("keeps the route that fits, even when it is offered third", async () => {
  const query = (name: string, required = false) => ({ name, in: "query", required, schema: { type: "string" } });
  const routes: Record<string, unknown[]> = { "/rates": [query("date")], "/rate/{base}/{quote}": [{ name: "base", in: "path", required: true, schema: { type: "string" } }, { name: "quote", in: "path", required: true, schema: { type: "string" } }], "/currency/{code}": [{ name: "code", in: "path", required: true, schema: { type: "string" } }] };
  const produck = {
    search: async (_: string, o: { provider?: string }) => (o.provider ? { candidates: Object.keys(routes).map((path) => ({ routeId: `m:get:${path}`, method: "GET", path, auth_status: "public" })) } : { providers: [{ id: "m", name: "Money" }] }),
    getRoute: async (id: string) => ({ schema: { parameters: routes[id.slice("m:get:".length)] } }),
  };
  vi.stubGlobal("fetch", vi.fn(async (_: string, init: RequestInit) => Response.json({ result: { structuredContent: { result: await new Function("produck", `return (${JSON.parse(String(init.body)).params.arguments.code})()`)(produck) } } })));
  const [found] = await findServices({ purpose: "answer", column: "Name", from: "Currency code", inputs: ["USD", "INR"] });
  expect(found!.asks.map((a) => a.template)).toEqual([{ route_id: "m:get:/currency/{code}", path_params: { code: "{input}" } }]);
});

it("knows who was found for the question itself, and reads whole pages first", async () => {
  const title = [{ name: "title", in: "path", required: true, description: "Use underscores instead of spaces.", schema: { type: "string" } }];
  const produck = {
    search: async (phrase: string, o: { provider?: string }) => (o.provider ? { candidates: ["/summary/{title}", "/html/{title}"].map((path) => ({ routeId: `${o.provider}:get:${path}`, method: "GET", path, auth_status: "public" })) } : { providers: [phrase.includes("encyclopedia") ? { id: "wide", name: "Wide" } : { id: "exact", name: "Exact" }] }),
    getRoute: async () => ({ schema: { parameters: title } }),
  };
  vi.stubGlobal("fetch", vi.fn(async (_: string, init: RequestInit) => Response.json({ result: { structuredContent: { result: await new Function("produck", `return (${JSON.parse(String(init.body)).params.arguments.code})()`)(produck) } } })));
  const found = await findServices({ purpose: "answer", column: "Name", from: "Company", inputs: ["Shopify"] });
  expect(found.map((s) => [s.id, !!s.fits])).toEqual(expect.arrayContaining([["exact", true], ["wide", false]]));
  expect(found.find((s) => s.id === "wide")!.asks.map((a) => a.template.route_id)).toEqual(["wide:get:/html/{title}", "wide:get:/summary/{title}"]);
  // Someone who only has to agree or disagree is asked for the short version.
  const check = await findServices({ purpose: "confirm", column: "Name", from: "Company", inputs: ["Shopify"] });
  expect(check[0]!.asks[0]!.template.route_id).toMatch(/summary/);
});

describe("free pages", () => {
  const page = () => signAsk({ service: "pages", name: "Pages", paid: false, template: { route_id: "pages:get:/page/html/{title}", path_params: { title: "{input_}" } } });
  const html = (first: string) => `<html><title>T</title><table><tr><th>Headquarters</th><td>Cupertino, California</td></tr></table><p>${first}</p></html>`;
  type Answer = { status: number; body?: unknown; headers?: Record<string, string> };
  /** Runs the code we send, as Produck does, against pages of ours. Keeps a small Redis. */
  const site = (pages: Record<string, Answer>, broken: string[] = []) => {
    const kept = new Map<string, string>();
    const commands: string[][] = [];
    const called: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit) => {
      if (url.startsWith("https://counter.test")) {
        const c = JSON.parse(String(init.body)) as string[];
        commands.push(c);
        if (broken.includes(c[0]!)) throw new Error("down");
        if (c[0] === "GET") return Response.json({ result: kept.get(c[1]!) ?? null });
        if (c[0] === "DEL") { kept.delete(c[1]!); return Response.json({ result: 1 }); }
        if (c[0] === "SET") { if (c.includes("NX") && kept.has(c[1]!)) return Response.json({ result: null }); kept.set(c[1]!, c[2]!); return Response.json({ result: "OK" }); }
        return Response.json({ result: "ok" });
      }
      const { code } = JSON.parse(String(init.body)).params.arguments;
      const produck = { call: async (r: { path_params: { title: string } }) => { called.push(r.path_params.title); await new Promise((done) => setTimeout(done, 20)); return pages[r.path_params.title] ?? { status: 404, body: "{}" }; } };
      return Response.json({ result: { structuredContent: { result: await new Function("produck", `return (${code})()`)(produck) } } });
    }));
    return { called, commands, kept };
  };
  const send = async (input: string) => (await ask(post({ ask: page(), input }))).json();
  beforeEach(() => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("UPSTASH_REDIS_REST_URL", "https://counter.test");
    vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "token");
  });
  const to = (location: string): Answer => ({ status: 301, headers: { location }, body: "" });
  it("follows a redirect only to the same thing", async () => {
    const { called } = site({
      "Apple_(company)": to("/w/rest.php/v1/page/Apple_Inc./html?redirect=no"), "Apple_Inc.": { status: 200, body: html("Apple Inc. is an American multinational technology company based in Cupertino, California.") },
      "Beat_(company)": to("/page/Beat_Records/html"), Beat_Records: { status: 200, body: html("Beat Records is a British record label that was founded by four musicians in London.") },
      Postman: to("/page/Mail_carrier/html"), Linear: to("/page/Linearity/html"),
      "Loop_(company)": to("/page/Loop_A/html"), Loop_A: to("/page/Loop_B/html"), Loop_B: to("/page/Loop_C/html"),
    });
    expect(await send("Apple (company)")).toMatchObject({ ok: true, body: { facts: { Headquarters: "Cupertino, California" } } });
    for (const name of ["Beat (company)", "Postman", "Linear", "Loop (company)"]) expect(await send(name), name).toMatchObject({ ok: true, body: {}, note: `has no page for “${name}”` });
    expect(called).not.toContain("Mail_carrier");
    expect(called).not.toContain("Loop_C");
  });
  it("counts a missing page as no answer, not as a failure", async () => {
    site({ Delta: { status: 200, body: "<html><title>Delta</title><p>Delta most commonly refers to:</p></html>" } });
    expect(await send("Zyqvorn Labs")).toMatchObject({ ok: true, body: {}, note: "has no page for “Zyqvorn Labs”" });
    expect(await send("Delta")).toMatchObject({ ok: true, body: { type: "disambiguation" }, note: "lists several things called “Delta”" });
  });
  const good = { "Tata_Motors": { status: 200, body: html("Tata Motors is an Indian automotive company with its main offices in Mumbai, India.") } };
  it("fetches a page once for everyone, also when two ask at the same moment", async () => {
    const { called, commands } = site(good);
    const both = await Promise.all([send("Tata Motors"), send("Tata Motors")]);
    expect(both.map((r) => r.body.facts.Headquarters)).toEqual(["Cupertino, California", "Cupertino, California"]);
    expect(await send("Tata Motors")).toMatchObject({ ok: true, from: expect.any(String) });
    expect(called).toEqual(["Tata_Motors"]);
    expect(commands.find((c) => c[0] === "SET" && c[1]!.startsWith("merit:reply:"))!.slice(3)).toEqual(["EX", "86400"]);
  });
  it("shares one visitor's wait with everyone", async () => {
    const { called } = site({ A: { status: 429, headers: { "retry-after": "13" }, body: "slow down" }, B: { status: 200, body: html("B is a company with a long enough first paragraph to be read as text here.") } });
    expect(await send("A")).toMatchObject({ ok: false, again: true, wait: 13, why: "asked us to wait 13 s" });
    const next = await send("B");
    expect(next).toMatchObject({ ok: false, again: true });
    expect(next.wait).toBeGreaterThan(0);
    expect(next.wait).toBeLessThanOrEqual(13);
    expect(called).toEqual(["A"]);
  });
  it.each([["GET"], ["SET"]])("still asks when the shared memory fails for %s", async (command) => {
    site(good, [command]);
    expect(await send("Tata Motors")).toMatchObject({ ok: true, body: { facts: { Headquarters: "Cupertino, California" } } });
  });
  it("limits the health check like any other free call", async () => {
    vi.stubEnv("UPSTASH_REDIS_REST_URL", "");
    const { called } = site({});
    expect((await health(post({}))).status).toBe(503);
    expect(called).toEqual([]);
    expect(vi.mocked(fetch)).not.toHaveBeenCalled();
  });
});

describe("overLimit", () => {
  beforeEach(() => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("UPSTASH_REDIS_REST_URL", "https://counter.test");
    vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "token");
  });
  it("counts paid calls for good and never sends the visitor's address", async () => {
    const fetch = answers("ok");
    vi.stubGlobal("fetch", fetch);
    expect(await overLimit(post({}), "paid")).toBeNull();
    const sent = String(fetch.mock.calls[0]![1].body);
    expect(JSON.parse(sent).slice(3)).toEqual(["merit:paid", expect.stringMatching(/^merit:paid:[0-9a-f]{24}$/), "300", "60", "0"]);
    expect(sent).not.toContain("1.2.3.4");
  });
  it.each(["total", "visitor"])("refuses at the %s limit", async (why) => {
    vi.stubGlobal("fetch", answers(why));
    const response = await overLimit(post({}), "paid");
    expect([response?.status, (await response?.json()).why]).toEqual([429, why]);
  });
  it("stays off when the counter is missing or broken", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("down"); }));
    expect((await overLimit(post({}), "paid"))?.status).toBe(503);
    vi.stubEnv("UPSTASH_REDIS_REST_URL", "");
    expect((await overLimit(post({}), "free"))?.status).toBe(503);
  });
});

describe("reusing replies", () => {
  const paid = () => signAsk({ service: "web", name: "Web", paid: true, template: { route_id: "web:post:/search", body: { query: "{input}" } } });
  const free = () => signAsk({ service: "geo", name: "Geo", paid: false, template: { route_id: "geo:get:/x", query: { name: "{input}" } } });
  /** Stands in for Redis and Produck, and keeps what was sent to each. */
  const world = (raw: unknown, broken?: string, failures: number[] = []) => {
    const kept = new Map<string, string>();
    const commands: string[][] = [];
    const produck = vi.fn(() => Response.json({ result: { structuredContent: { result: { raw, ms: 7 } } } }));
    vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit) => {
      if (!url.startsWith("https://counter.test")) return produck();
      const command = JSON.parse(String(init.body)) as string[];
      commands.push(command);
      if (command[0] === broken) throw new Error("down");
      if (command[0] === "SET") kept.set(command[1]!, command[2]!);
      if (command[0] === "ZADD") failures.push(Number(command[2]));
      if (command[0] === "ZCOUNT") return Response.json({ result: failures.filter((t) => t >= Number(command[2])).length });
      return Response.json({ result: command[0] === "GET" ? (kept.get(command[1]!) ?? null) : "ok" });
    }));
    const sent = (name: string) => commands.filter((c) => c[0] === name);
    return { produck, sent };
  };
  const answer = { status: 200, body: { city: "Kyoto" } };
  const send = async (a: unknown, headers = {}) => (await ask(post({ ask: a, input: "Nintendo" }, headers))).json();
  beforeEach(() => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("UPSTASH_REDIS_REST_URL", "https://counter.test");
    vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "token");
    vi.stubEnv("SHARED_PAID", "1");
  });
  it("refuses a paid call on our own account, unless that was switched on", async () => {
    vi.stubEnv("SHARED_PAID", "");
    const { produck, sent } = world(answer);
    expect(await send(paid())).toEqual({ ok: false, why: "needs your own Produck key", again: false, paused: true, ms: 0 });
    expect(produck).not.toHaveBeenCalled();
    expect(sent("EVAL")).toHaveLength(0);
    expect(await send(paid(), { "x-produck-key": "made-up-key-1234" })).toMatchObject({ ok: true });
    expect(await send(free())).toMatchObject({ ok: true });
  });
  it("answers the same paid question once a day without paying again", async () => {
    const { produck, sent } = world(answer);
    const first = await send(paid());
    expect(first).toMatchObject({ ok: true, body: { city: "Kyoto" } });
    expect(first.from).toBeUndefined();
    const second = await send(paid());
    expect(second).toMatchObject({ ok: true, body: { city: "Kyoto" } });
    expect(Date.now() - Date.parse(second.from)).toBeLessThan(5000);
    expect(produck).toHaveBeenCalledTimes(1);
    expect(sent("EVAL")).toHaveLength(1);
    expect(sent("SET")[0]!.slice(3)).toEqual(["EX", "86400"]);
    expect(sent("SET")[0]![1]).toMatch(/^merit:reply:[0-9a-f]{64}$/);
  });
  it("does not remember failures, free calls, big replies or calls on a visitor's own key", async () => {
    for (const [raw, a, headers] of [
      [{ error: "out_of_credits" }, paid(), {}],
      [answer, free(), {}],
      [{ status: 200, body: { text: "x".repeat(100_001) } }, paid(), {}],
      [answer, paid(), { "x-produck-key": "made-up-key-1234" }],
    ] as const) {
      const { sent } = world(raw);
      await send(a, headers);
      expect(sent("SET")).toHaveLength(0);
    }
  });
  it("keeps a looked-up value, such as a price, for minutes and not for a day", async () => {
    const { sent } = world(answer);
    await send(signAsk({ service: "price", name: "Price", paid: true, template: { route_id: "price:get:/price", query: { symbol: "{input}" } } }));
    expect(sent("SET")[0]!.slice(3)).toEqual(["EX", "600"]);
  });
  it("pauses paid calls after four failures in a day, and keeps free ones going", async () => {
    const { produck } = world({ status: 502 });
    for (let n = 0; n < 4; n++) expect(await send(paid())).toMatchObject({ ok: false, why: "answered 502" });
    expect(await send(paid())).toMatchObject({ ok: false, paused: true, again: false });
    expect(produck).toHaveBeenCalledTimes(4);
    expect(await send(free())).toMatchObject({ why: "answered 502" });
    expect(await send(paid(), { "x-produck-key": "made-up-key-1234" })).toMatchObject({ why: "answered 502" });
    expect(produck).toHaveBeenCalledTimes(6);
  });
  it("starts paid calls again once a failure is a day old", async () => {
    const day = 24 * 60 * 60 * 1000;
    const { produck } = world(answer, undefined, [day + 5000, day + 4000, 1000, 1000].map((ago) => Date.now() - ago));
    expect(await send(paid())).toMatchObject({ ok: true });
    expect(produck).toHaveBeenCalledTimes(1);
  });
  it("counts a paid call that never came back as a failure, but not a refusal or a free one", async () => {
    const lost = world(answer);
    lost.produck.mockImplementation(() => { throw Object.assign(new Error("slow"), { name: "TimeoutError" }); });
    await send(paid());
    expect(lost.sent("ZADD")).toHaveLength(1);
    for (const [raw, a] of [[{ error: "out_of_credits" }, paid()], [{ status: 502 }, free()]] as const) {
      const { sent } = world(raw);
      await send(a);
      expect(sent("ZADD")).toHaveLength(0);
    }
  });
  it("makes no paid call when it can't tell how many have failed", async () => {
    const { produck } = world(answer, "ZCOUNT");
    expect(await send(paid())).toMatchObject({ ok: false, paused: true });
    expect(produck).not.toHaveBeenCalled();
  });
  it("gives a slow service 13 seconds, inside Produck's 15", async () => {
    const codes: string[] = [];
    world(answer);
    const real = fetch;
    vi.stubGlobal("fetch", async (url: string, init: RequestInit) => { if (url.includes("tryproduck")) codes.push(JSON.parse(String(init.body)).params.arguments.code); return real(url, init); });
    await send(paid());
    expect(codes[0]).toContain("13000");
  });
  it("gives a visitor's call back when Produck refused it", async () => {
    const { sent } = world({ error: "out_of_credits" });
    expect(await send(paid())).toMatchObject({ ok: false, busy: true });
    const [take, back] = sent("EVAL");
    expect(back![1]).toContain("DECR");
    expect(back!.slice(3)).toEqual(take!.slice(3, 5));
    const fine = world(answer);
    await send(paid());
    expect(fine.sent("EVAL")).toHaveLength(1);
  });
  it.each(["GET", "SET"])("carries on when the memory is down for %s", async (broken) => {
    world(answer, broken);
    expect(await send(paid())).toMatchObject({ ok: true, body: { city: "Kyoto" } });
  });
  it("does not sign with the Produck key itself", () => {
    const a = paid();
    for (const n of [1, 2]) expect(a.sig).not.toBe(createHmac("sha256", "test-key-1234").update(`merit-ask-${n}:true:${JSON.stringify(a.template)}`).digest("base64url"));
    expect(isOurs(a)).toBe(true);
  });
});

it("reads a visitor's own key only when it looks like one", () => {
  expect(ownKey(post({}, { "x-produck-key": "made-up-key-1234" }))).toBe("made-up-key-1234");
  expect(ownKey(post({}, { "x-produck-key": "a b" }))).toBeUndefined();
});
