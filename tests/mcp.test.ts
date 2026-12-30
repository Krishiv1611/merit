import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { POST } from "../app/mcp/route";

const COUNTRY: Record<string, string> = { Jaipur: "India", Osaka: "Japan", Lyon: "France", Quito: "Ecuador" };
const field = { name: "name", in: "query", required: true, type: "string", choices: false };
const offer = (id: string, auth: string) => ({ id, name: id, usable: 1, routes: [{ id: `${id}:get:/x`, method: "GET", auth, fields: [field] }] });
/** Stands in for Redis and Produck. `sent` lists the routes that were really called. */
const world = (offers: unknown[], { failures = 0, limit = "ok" } = {}) => {
  const sent: string[] = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit) => {
    const body = JSON.parse(String(init.body));
    if (url.startsWith("https://counter.test")) return Response.json({ result: body[0] === "ZCOUNT" ? failures : body[0] === "GET" ? null : limit });
    const { name, arguments: { code } } = body.params;
    if (name === "search") return Response.json({ result: { structuredContent: { result: code.includes("encyclopedia article summary") ? [] : offers } } });
    const asked = JSON.parse(/const request = (\{.*?\}), slot/.exec(code)![1]!);
    sent.push(asked.route_id);
    return Response.json({ result: { structuredContent: { result: { raw: { status: 200, body: { country: COUNTRY[asked.query.name] } }, ms: 1 } } } });
  }));
  return sent;
};
const fill = async () => {
  const args = { columns: [{ name: "City" }, { name: "Country" }], rows: [["Jaipur", "India"], ["Osaka", "Japan"], ["Lyon", "France"], ["Quito", ""]] };
  const response = await POST(new Request("https://merit.test/mcp", { method: "POST", body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "fill_list", arguments: args } }) }));
  return (await response.json()).result;
};
beforeEach(() => {
  for (const [k, v] of Object.entries({ NODE_ENV: "production", PRODUCK_API_KEY: "test-key-1234", UPSTASH_REDIS_REST_URL: "https://counter.test", UPSTASH_REDIS_REST_TOKEN: "token" })) vi.stubEnv(k, v);
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

it("fills from a free service and makes no paid call", async () => {
  const sent = world([offer("geo", "public"), offer("rich", "instant")]);
  const { filled } = JSON.parse((await fill()).content[0].text);
  expect(filled).toMatchObject([{ row: "Quito", value: "Ecuador", service: "geo" }]);
  expect(sent.some((id) => id.startsWith("rich"))).toBe(false);
});
it("says why nothing came back when only paid services could answer", async () => {
  const sent = world([offer("rich", "instant")]);
  const { services } = JSON.parse((await fill()).content[0].text);
  expect(services[0].problem).toBe("Only services that cost credits offer this. Use your own Produck key to try them.");
  expect(sent).toEqual([]);
});
it("refuses a column name it doesn't know instead of guessing", async () => {
  world([offer("geo", "public")]);
  const args = { columns: [{ name: "Company" }, { name: "City" }, { name: "Country", from: "Headquarter city" }], rows: [["A", "x", "y"]] };
  const response = await POST(new Request("https://merit.test/mcp", { method: "POST", body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "fill_list", arguments: args } }) }));
  expect((await response.json()).result).toMatchObject({ isError: true, content: [{ text: "There is no earlier column called “Headquarter city”." }] });
});
it("passes on a limit as an error an agent can read", async () => {
  world([offer("geo", "public")], { limit: "visitor" });
  expect(await fill()).toMatchObject({ isError: true, content: [{ text: expect.stringContaining("today's limit") }] });
});
const rpc = async (method: string, params: unknown = {}) => (await (await POST(new Request("https://merit.test/mcp", { method: "POST", body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) }))).json()).result;
it("offers the audition first, and answers it with a call and a file", async () => {
  world([offer("geo", "public"), offer("rich", "instant")]);
  expect((await rpc("tools/list")).tools.map((t: { name: string }) => t.name)).toEqual(["audition", "fill_list"]);
  const { content } = await rpc("tools/call", { name: "audition", arguments: { want: "Country", kind: "City", known: [["Jaipur", "India"], ["Osaka", "Japan"], ["Lyon", "France"]] } });
  expect(JSON.parse(content[0].text)).toMatchObject({ winner: { name: "geo", call: expect.stringContaining("produck"), file: expect.stringContaining("lookup") } });
  expect(content[0].text).not.toContain('"sig"');
  expect(await rpc("tools/call", { name: "audition", arguments: { want: "Country", known: "India" } })).toMatchObject({ isError: true, content: [{ text: expect.stringContaining("known") }] });
});
