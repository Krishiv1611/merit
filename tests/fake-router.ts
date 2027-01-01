import { createServer } from "node:http";
import type { AddressInfo } from "node:net";

const now = () => Math.floor(Date.now() / 1000);
/** Small copies of real replies, taken on 31 December 2026. */
export const REPLIES: Record<string, (r: any) => unknown> = {
  "frankfurter:get:/rate/{base}/{quote}": (r) => ({ date: new Date().toISOString().slice(0, 10), base: r.path_params.base, quote: r.path_params.quote, rate: 93.56 }),
  "coingecko:get:/simple/price": () => ({ bitcoin: { usd: 50_000, inr: 4_681_000, last_updated_at: now() } }),
  "open-meteo-geocoding:get:/v1/search": (r) => (r.query.name === "Nowhere" ? { generationtime_ms: 0.1 } : { results: [{ id: 1, name: r.query.name, latitude: -1.28, longitude: 36.82, country_code: "KE", country: "Kenya", timezone: "Africa/Nairobi" }], generationtime_ms: 0.4 }),
  "wikipedia:get:/page/summary/{title}": (r) => ({ type: "standard", title: r.path_params.title, description: "Capital and largest city of Kenya", coordinates: { lat: -1.286, lon: 36.817 } }),
  "exa:post:/search": () => ({ requestId: "a", resolvedSearchType: "", results: [{ id: "https://a.test/danube", title: "The Danube", url: "https://a.test/danube" }], searchTime: 190 }),
  "tavily:post:/search": (r) => ({ query: r.body.query, answer: null, follow_up_questions: null, images: [], results: [{ id: "x-00", title: "Danube", url: "https://b.test/danube", content: "The Danube flows through Budapest.", raw_content: null, score: 0.9 }], response_time: 0.5, request_id: "b" }),
  "firecrawl:post:/search": () => ({ success: true, id: "c", data: { web: [{ url: "https://c.test/danube", title: "Danube river", description: "Budapest lies on the Danube.", position: 1 }] }, lane: "instant" }),
  "firecrawl:post:/scrape": (r) => ({ success: true, data: { markdown: "# Budapest\nThe river that runs through Budapest is the Danube.", metadata: { title: "Budapest", url: r.body.url, sourceURL: r.body.url, statusCode: 200 } } }),
  "tavily:post:/extract": (r) => ({ results: [{ url: r.body.urls[0], title: "Budapest", raw_content: "The river that runs through Budapest is the Danube.", images: [] }], failed_results: [], response_time: 0.7, request_id: "d" }),
  "exa:post:/contents": (r) => ({ request_id: "e", results: [{ id: r.body.urls[0], url: r.body.urls[0], title: "Budapest", text: "The river that runs through Budapest is the Danube.", author: null }], statuses: [], searchTime: 3 }),
  "osv:post:/v1/query": () => ({}),
  "resend:post:/emails": () => ({ id: "sent" }),
};

/** A Produck of our own on a local port: it runs the code it is sent, over MCP and REST. */
export async function fakeRouter() {
  const seen: { calls: any[]; auth: Set<string>; requests: number } = { calls: [], auth: new Set(), requests: 0 };
  const change: { reply?: (r: any) => any; status?: number; loseReply?: boolean; run?: any; stream?: boolean } = {};
  const produck = {
    search: async () => ({ mode: "providers" }), getRoute: async () => ({}),
    call: async (r: any) => {
      seen.calls.push(r);
      const own = await change.reply?.(r);
      if (own) return own;
      const body = REPLIES[r.route_id]?.(r);
      return body ? { route_id: r.route_id, status: 200, headers: { "content-type": "application/json" }, body, body_truncated: false, validation_warnings: [], latency_ms: 3 } : { error: "route_not_found", route_id: r.route_id };
    },
  };
  const server = createServer((request, response) => {
    let text = "";
    request.on("data", (d) => (text += d));
    request.on("end", async () => {
      seen.requests++; seen.auth.add(String(request.headers.authorization));
      if (change.status) { response.writeHead(change.status, { "content-type": "text/html" }); return response.end(`<h1>${change.status}</h1>`); }
      const message = JSON.parse(text || "{}");
      const json = (body: unknown, headers = {}) => { if (change.loseReply) return response.destroy(); if (change.stream) { response.writeHead(200, { "content-type": "text/event-stream" }); return response.end(`event: message\ndata: {"jsonrpc":"2.0","method":"notifications/progress","params":{"progress":1}}\n\nevent: message\ndata: ${JSON.stringify(body)}\n\n`); } response.writeHead(200, { "content-type": "application/json", ...headers }); response.end(JSON.stringify(body)); };
      if (message.method === "initialize") return json({ jsonrpc: "2.0", id: message.id, result: { protocolVersion: "2025-06-18" } }, { "mcp-session-id": "s1" });
      if (message.method === "tools/list") return json({ jsonrpc: "2.0", id: message.id, result: { tools: [{ name: "search", description: "Find" }, { name: "execute", description: "Run" }] } });
      const code = message.params?.arguments?.code ?? message.code;
      let result: any = null, error: string | null = null;
      try { result = (await new Function("produck", `return (${code})()`)(produck)) ?? null; } catch (e) { error = String((e as Error).message); }
      const run = change.run ?? { result, error, logs: [], latency_ms: 5 };
      json(request.url!.startsWith("/mcp") ? { jsonrpc: "2.0", id: message.id, result: { content: [{ type: "text", text: JSON.stringify(run) }], structuredContent: run, ...((error || result?.status >= 400) && { isError: true }) } } : run);
    });
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  return { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, seen, change, close: () => { server.closeAllConnections(); server.close(); } };
}
