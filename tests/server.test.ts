import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as ask } from "../app/api/ask/route";
import { findServices, isOurs, signAsk } from "../server/find";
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
    expect(JSON.parse(sent).slice(3)).toEqual(["merit:paid", expect.stringMatching(/^merit:paid:[0-9a-f]{24}$/), "80", "14", "0"]);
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

it("reads a visitor's own key only when it looks like one", () => {
  expect(ownKey(post({}, { "x-produck-key": "made-up-key-1234" }))).toBe("made-up-key-1234");
  expect(ownKey(post({}, { "x-produck-key": "a b" }))).toBeUndefined();
});
