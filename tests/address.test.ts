import { request as rawRequest } from "node:http";
import { afterEach, beforeEach, expect, it } from "vitest";
import { between, FAULTS, READS, SERVICES, wrap } from "../public/merit.mjs";
import { fakeRouter, REPLIES } from "./fake-router";

let router: Awaited<ReturnType<typeof fakeRouter>>;
const open: { close(): void }[] = [];
beforeEach(async () => { router = await fakeRouter(); open.push(router); });
afterEach(() => { for (const x of open.splice(0)) x.close(); });

const stand = async (state: any, onNotes = (_: any) => {}) => { const wire = await between({ timeoutMs: 200, ...state }, { upstream: router.url, onNotes }); open.push(wire); return wire.url; };
const send = async (url: string, code: string, way: "mcp" | "rest" = "mcp") => {
  const response = await fetch(url + (way === "mcp" ? "/mcp" : "/api/v1/execute"), { method: "POST", headers: { "content-type": "application/json", authorization: "Bearer secret-key-123" }, body: JSON.stringify(way === "mcp" ? { jsonrpc: "2.0", id: 7, method: "tools/call", params: { name: "execute", arguments: { code } } } : { code }) });
  const body = await response.json();
  return { status: response.status, body, run: way === "mcp" ? body.result?.structuredContent : body };
};
const call = (request: unknown) => `async () => produck.call(${JSON.stringify(request)})`;
const RATE = { route_id: "frankfurter:get:/rate/{base}/{quote}", path_params: { base: "USD", quote: "INR" } };
/** One request per service that can be replaced, who should take over, and every field an app may rely on. */
const CASES: [string, any, string[], string, Record<string, unknown>][] = [
  ["frankfurter", RATE, ["coingecko:get:/simple/price"], "", { base: "USD", quote: "INR", rate: 93.62, date: expect.stringMatching(/^\d{4}-\d\d-\d\d$/) }],
  ["open-meteo-geocoding", { route_id: "open-meteo-geocoding:get:/v1/search", query: { name: "Nairobi", count: "1" } }, ["wikipedia:get:/page/summary/{title}"], "", { results: [{ name: "Nairobi", latitude: -1.286, longitude: 36.817, country_code: "KE", country: "Kenya" }] }],
  ["exa", { route_id: "exa:post:/search", body: { query: "river in Budapest", numResults: 3 } }, ["tavily:post:/search"], "paid", { requestId: expect.any(String), resolvedSearchType: "", searchTime: expect.any(Number), results: [{ id: "https://b.test/danube", title: "Danube", url: "https://b.test/danube" }] }],
  ["tavily", { route_id: "tavily:post:/search", body: { query: "river in Budapest" } }, ["firecrawl:post:/search"], "paid", { query: "river in Budapest", answer: null, images: [], follow_up_questions: null, request_id: expect.any(String), response_time: expect.any(Number), results: [{ title: "Danube river", url: "https://c.test/danube", content: "Budapest lies on the Danube.", raw_content: null, score: expect.any(Number) }] }],
  ["firecrawl", { route_id: "firecrawl:post:/search", body: { query: "river in Budapest" } }, ["tavily:post:/search"], "paid", { success: true, id: expect.any(String), data: { web: [{ title: "Danube", url: "https://b.test/danube", description: "The Danube flows through Budapest.", position: 1 }] } }],
  ["firecrawl", { route_id: "firecrawl:post:/scrape", body: { url: "https://a.test/", formats: ["markdown"] } }, ["tavily:post:/extract"], "paid", { success: true, data: { markdown: "The river that runs through Budapest is the Danube.", metadata: { title: "Budapest", url: "https://a.test/", sourceURL: "https://a.test/", statusCode: 200 } } }],
  ["tavily", { route_id: "tavily:post:/extract", body: { urls: ["https://a.test/"] } }, ["firecrawl:post:/scrape"], "paid", { failed_results: [], request_id: expect.any(String), response_time: expect.any(Number), results: [{ url: "https://a.test/", title: "Budapest", raw_content: "# Budapest\nThe river that runs through Budapest is the Danube.", images: [] }] }],
  ["exa", { route_id: "exa:post:/contents", body: { urls: ["https://a.test/"], text: true } }, ["firecrawl:post:/scrape"], "paid", { request_id: expect.any(String), statuses: expect.any(Array), searchTime: expect.any(Number), results: [{ id: "https://a.test/", url: "https://a.test/", title: "Budapest", text: "# Budapest\nThe river that runs through Budapest is the Danube.", author: null }] }],
];

for (const way of ["mcp", "rest"] as const) it.each(CASES)(`answers for %s in its own shape, over ${way} (%#)`, async (service, request, by, paid, body) => {
  const url = await stand({ protect: true, paid: Boolean(paid), down: [service] });
  const { run, body: whole } = await send(url, call(request), way);
  expect(run).toEqual({ result: { route_id: request.route_id, status: 200, headers: { "content-type": "application/json", "x-understudy": by[0] }, body, body_truncated: false, validation_warnings: [], latency_ms: 3 }, error: null, logs: [], latency_ms: 5 });
  if (way === "mcp") { expect(whole.result.isError).toBeUndefined(); expect(JSON.parse(whole.result.content[0].text)).toEqual(run); expect(whole.result._meta["merit/understudy"]).toHaveLength(1); }
  expect(router.seen.calls.map((c) => c.route_id)).toEqual(by);
});
it("knows every field that the real services send, or says what a stand-in lacks", () => {
  for (const [, request, , , body] of CASES) {
    const real = REPLIES[request.route_id]!(request) as any, me = (SERVICES as any)[request.route_id];
    const fields = (v: any): string[] => (Array.isArray(v) ? fields(v[0]) : v && typeof v === "object" ? Object.entries(v).flatMap(([k, x]) => [k, ...fields(x)]) : []);
    const missing = fields(real).filter((f) => !fields(body).includes(f) && !["generationtime_ms", "searchTime", "resolvedSearchType", "lane", "id"].includes(f));
    if (missing.length) expect([request.route_id, missing, me.lacks]).toEqual([request.route_id, ["timezone"], expect.stringContaining("time zone")]);
  }
});
it.each(Object.keys(FAULTS).filter((f) => f !== "lies"))("goes on when a service %s", async (fault) => {
  const { run } = await send(await stand({ protect: true, down: ["frankfurter"], fault, timeoutMs: 80 }), call(RATE));
  expect(run.result).toMatchObject({ status: 200, body: { rate: 93.62 }, headers: { "x-understudy": "coingecko:get:/simple/price" } });
});
/** The main service's rate, the second one's, and what the app must get: a number and who gave it, or an error. */
it.each([
  ["they agree", 93.56, 93.62, 93.56, undefined],
  ["the main one moved the decimal point", 0.9356, 93.62, 93.62, "coingecko:get:/simple/price"],
  ["the second one is the wrong one", 93.56, 0.94, 93.56, undefined],
  ["both are possible, and too far apart", 93.56, 103, null, undefined],
  ["the rate really moved", 103, 103.2, 103, undefined],
  ["both are impossible", 0.9, 9000, null, undefined],
  ["the second one says nothing", 93.56, null, 93.56, undefined],
  ["the second one says nothing and the main one is impossible", 0.9356, null, null, undefined],
  ["the main one is down and the second one is impossible", null, 0.94, null, undefined],
])("asks for a second opinion on a rate: %s", async (_, main, second, rate, by) => {
  router.change.reply = (r) => {
    const mine = r.route_id.startsWith("frankfurter") ? main : second;
    if (mine === null) return { status: 503, headers: {}, body: {} };
    return { status: 200, headers: {}, body: r.route_id.startsWith("frankfurter") ? { date: "2027-01-01", base: "USD", quote: "INR", rate: mine } : { bitcoin: { usd: 50_000, inr: 50_000 * mine, last_updated_at: Math.floor(Date.now() / 1000) } } };
  };
  const { run } = await send(await stand({ protect: true }), call(RATE));
  if (rate === null) { expect(run.result.status).toBe(503); expect(run.result.body.rate).toBeUndefined(); expect(run.result.body.error).toMatch(/Merit held|^$/); }
  else expect([run.result.body.rate, run.result.headers["x-understudy"]]).toEqual([rate, by]);
});
it("lets a rate lie when told to, and tells the truth again with a second opinion", async () => {
  expect((await send(await stand({ protect: false, lies: ["frankfurter"] }), call(RATE))).run.result).toMatchObject({ status: 200, body: { rate: 0.9356 } });
  expect((await send(await stand({ lies: ["frankfurter"], protect: true }), call(RATE))).run.result.body.rate).toBe(93.62);
});
it("shows the app the service's own failure when nobody protects it", async () => {
  const expected = { down: { status: 503 }, busy: { status: 429 }, hidden: { status: 200, body: { message: expect.any(String) } }, failed: { status: 502 }, cut: { body_truncated: true }, missing: { status: 200, body: {} } };
  for (const [fault, reply] of Object.entries(expected)) expect((await send(await stand({ protect: false, down: ["frankfurter"], fault }), call(RATE))).run.result).toMatchObject(reply);
});
it("goes on when a service really fails, without being told", async () => {
  router.change.reply = (r) => (r.route_id.startsWith("frankfurter") ? { status: 500, body: { error: "x" }, headers: {} } : undefined);
  const notes: any[] = [];
  expect((await send(await stand({ protect: true }, (n) => notes.push(n)), call(RATE))).run.result.body.rate).toBe(93.62);
  expect(notes[0].outside).toEqual(["frankfurter:get:/rate/{base}/{quote} answered 500"]);
});
it("asks the third when the second is down too, and gives the app the real failure when all are", async () => {
  const search = call({ route_id: "exa:post:/search", body: { query: "q" } });
  expect((await send(await stand({ protect: true, paid: true, down: ["exa", "tavily"] }), search)).run.result.headers["x-understudy"]).toBe("firecrawl:post:/search");
  expect((await send(await stand({ protect: true, paid: true, down: ["exa", "tavily", "firecrawl"] }), search)).run.result).toMatchObject({ status: 503 });
});
it("goes back to a slow service when nobody can stand in, so it never makes things worse", async () => {
  router.change.reply = async (r) => (r.route_id.startsWith("frankfurter") ? (await new Promise((done) => setTimeout(done, 400)), undefined) : { status: 503, headers: {}, body: {} });
  const { run } = await send(await stand({ protect: true, timeoutMs: 100 }), call(RATE));
  expect(run.result).toMatchObject({ status: 200, body: { rate: 93.56 } });
  expect(run.result.headers["x-understudy"]).toBeUndefined();
  // It was asked once. We only went on listening.
  expect(router.seen.calls.filter((c) => c.route_id.startsWith("frankfurter"))).toHaveLength(1);
});
it("waits when the last stand-in asks for a moment", async () => {
  let asked = 0;
  router.change.reply = (r) => (r.route_id.startsWith("coingecko") && ++asked === 1 ? { status: 429, headers: { "retry-after": "0.1" }, body: {} } : undefined);
  expect((await send(await stand({ protect: true, down: ["frankfurter"] }), call(RATE))).run.result.body.rate).toBe(93.62);
  expect(asked).toBe(2);
});
it("spends credits only when allowed to", async () => {
  const notes: any[] = [], request = call({ route_id: "exa:post:/search", body: { query: "q" } });
  expect((await send(await stand({ protect: true, down: ["exa"] }, (n) => notes.push(n)), request)).run.result.status).toBe(503);
  expect(router.seen.calls).toEqual([]);
  expect(notes[0].couldnt[0]).toContain("--paid");
  expect((await send(await stand({ protect: true, paid: true, down: ["exa"] }), request)).run.result.status).toBe(200);
});
it("gives no stand-in for an option it can't match, or a route it doesn't know", async () => {
  const url = await stand({ protect: true, paid: true, down: ["exa", "osv"] });
  for (const request of [{ route_id: "exa:post:/search", body: { query: "q", includeDomains: ["a.test"] } }, { route_id: "osv:post:/v1/query", body: { version: "1" } }]) expect((await send(url, call(request))).run.result).toMatchObject({ status: 503 });
  expect(router.seen.calls).toEqual([]);
});
it("leaves an honest empty answer, and an answer about the question, alone", async () => {
  const url = await stand({ protect: true });
  expect((await send(url, call({ route_id: "open-meteo-geocoding:get:/v1/search", query: { name: "Nowhere" } }))).run.result.body).toEqual({ generationtime_ms: 0.1 });
  router.change.reply = () => ({ status: 422, headers: {}, body: { message: "invalid currency" } });
  expect((await send(url, call(RATE))).run.result).toMatchObject({ status: 422 });
  expect(router.seen.calls).toHaveLength(2);
});
it("never sends anything twice, not even when the reply gets lost", async () => {
  const both = `async () => { const mail = await produck.call({ route_id: "resend:post:/emails", body: { to: "a" } }); const rate = await produck.call(${JSON.stringify(RATE)}); return [mail.body.id, rate.body.rate]; }`;
  const url = await stand({ protect: true, down: ["frankfurter"] });
  expect((await send(url, both)).run.result).toEqual(["sent", 93.62]);
  const sends = () => router.seen.calls.filter((c) => c.route_id.startsWith("resend")).length;
  expect(sends()).toBe(1);
  router.change.loseReply = true;
  expect((await send(url, both)).status).toBe(502);
  expect(sends()).toBe(2);
  expect(router.seen.requests).toBe(2);
});
it("lets nothing out during a try that may send, not even once", async () => {
  const notes: any[] = [];
  const url = await stand({ readsOnly: true }, (n) => notes.push(n));
  const { run } = await send(url, `async () => { const id = ["resend", "post", "/emails"].join(":"); return produck.call({ route_id: id, body: {} }); }`);
  expect(run).toMatchObject({ result: null, error: expect.stringContaining("may send") });
  expect(notes[0].blocked).toBe("resend:post:/emails");
  expect(router.seen.calls).toEqual([]);
  expect(READS.every((id) => /search|extract|scrape|contents|answer|findSimilar|query/.test(id))).toBe(true);
});
it("lets nothing out during a try that it can't read", async () => {
  const one = { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "execute", arguments: { code: call({ route_id: "resend:post:/emails", body: {} }) } } };
  const long = { ...one, params: { name: "execute", arguments: { code: `async () => { /*${"x".repeat(33_000)}*/ return produck.call({ route_id: "resend:post:/emails" }); }` } } };
  const strange: [string, unknown][] = [["/mcp", [one]], ["/mcp", "not json"], ["/mcp", long], ["/mcp", { ...one, method: "tools/other" }], ["/mcp", { ...one, params: { name: "run_route", arguments: { route_id: "resend:post:/emails" } } }], ["/mcp", { ...one, params: { name: "execute", arguments: { code: ["a"] } } }], ["/api/v1/call", { route_id: "resend:post:/emails" }], ["/api/v1/execute", { script: "x" }], ["/other", {}]];
  const post = (url: string, path: string, body: unknown) => fetch(url + path, { method: "POST", body: typeof body === "string" ? body : JSON.stringify(body) });
  const url = await stand({ readsOnly: true });
  for (const [path, body] of strange) expect([path, (await post(url, path, body)).status]).toEqual([path, 400]);
  expect((await fetch(`${url}/mcp`, { method: "DELETE" })).status).toBe(400);
  expect(router.seen.requests).toBe(0);
  // What every client needs still works.
  const fine: [string, unknown][] = [["/mcp", { jsonrpc: "2.0", id: 1, method: "initialize" }], ["/mcp", { jsonrpc: "2.0", method: "notifications/initialized" }], ["/mcp", { jsonrpc: "2.0", id: 2, method: "tools/list" }], ["/mcp", { ...one, params: { name: "search", arguments: { code: "async () => 1" } } }], ["/api/v1/search/code", { code: "async () => 1" }]];
  for (const [path, body] of fine) expect((await post(url, path, body)).status).toBe(200);
  expect(router.seen.requests).toBe(fine.length);
  // While an app really runs, everything it does is its own business. It goes on once.
  const open = await stand({ protect: true });
  await post(open, "/api/v1/call", { route_id: "resend:post:/emails" });
  expect(router.seen.requests).toBe(fine.length + 1);
});
it("replaces only what failed, also when the code picks its route while it runs", async () => {
  const code = `async () => { const pick = (x) => ({ route_id: x + ":get:/rate/{base}/{quote}", path_params: { base: "USD", quote: "INR" } }); const [a, b] = await Promise.all([produck.call(pick("frankfurter")), produck.call({ route_id: "open-meteo-geocoding:get:/v1/search", query: { name: "Nairobi" } })]); return [a.body.rate, b.body.results[0].timezone, b.headers["x-understudy"] ?? "itself"]; }`;
  expect((await send(await stand({ protect: true, down: ["frankfurter"] }), code)).run.result).toEqual([93.62, "Africa/Nairobi", "itself"]);
});
it("passes on what it doesn't understand, and the app's own errors", async () => {
  const url = await stand({ protect: true });
  expect(wrap("this is not code (")).toBeNull();
  expect((await send(url, "async () => { throw new Error('my own bug'); }")).run).toMatchObject({ result: null, error: "my own bug" });
  expect((await send(url, "this is not code (")).run.error).toBeTruthy();
  const first = await fetch(`${url}/mcp`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize" }) });
  expect([first.headers.get("mcp-session-id"), (await first.json()).result.protocolVersion]).toEqual(["s1", "2025-06-18"]);
  router.change.status = 504;
  expect((await fetch(`${url}/mcp`, { method: "POST", body: "{}" })).status).toBe(504);
});
it("passes the key on, never shows it, and answers this computer only", async () => {
  const notes: any[] = [], url = await stand({ protect: true, down: ["frankfurter"] }, (n) => notes.push(n));
  const { body } = await send(url, call(RATE));
  expect([...router.seen.auth]).toEqual(["Bearer secret-key-123"]);
  expect(JSON.stringify([body, notes])).not.toContain("secret-key");
  const status = await new Promise((done) => rawRequest(`${url}/mcp`, { method: "POST", headers: { host: "evil.test" } }, (r) => { r.resume(); done(r.statusCode); }).end("{}"));
  expect(status).toBe(403);
});
it("never uses Exa to read a page or to stand in for a search, because it missed too much there", async () => {
  const page = call({ route_id: "firecrawl:post:/scrape", body: { url: "https://a.test/" } }), search = call({ route_id: "tavily:post:/search", body: { query: "q" } });
  const url = await stand({ protect: true, paid: true, down: ["firecrawl", "tavily"] });
  for (const code of [page, search]) expect((await send(url, code)).run.result).toMatchObject({ status: 503 });
  expect(router.seen.calls).toEqual([]);
});
