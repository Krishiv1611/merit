import { mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { alike, judge, tryOn } from "../public/merit.mjs";
import { fakeRouter } from "./fake-router";

let router: Awaited<ReturnType<typeof fakeRouter>>, folder = "", said = "";
beforeEach(async () => { router = await fakeRouter(); folder = mkdtempSync(join(tmpdir(), "try it ")); said = ""; vi.spyOn(console, "log").mockImplementation((line) => void (said += `${line}\n`)); });
afterEach(() => { vi.restoreAllMocks(); router.close(); rmSync(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); });

/** A small program with Produck's address written into it, as most are. */
const ASK = (request: string) => `const send = async (code) => { const r = await fetch("https://agentic.tryproduck.com/mcp", { method: "POST", headers: { "content-type": "application/json", authorization: "Bearer k" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "execute", arguments: { code } } }) }); return (await r.json()).result.structuredContent.result; };
const reply = await send(\`async () => produck.call(${request})\`);
`;
const RATE = ASK('{ route_id: "frankfurter:get:/rate/{base}/{quote}", path_params: { base: "USD", quote: "INR" } }');
const PRICE = `${RATE}if (!reply.body.rate) throw new Error("no rate"); console.log(\`49 dollars is \${(49 * reply.body.rate).toFixed(2)} rupees\`);`;
const SEARCH = `${ASK('{ route_id: "exa:post:/search", body: { query: "river in Budapest" } }')}console.log(reply.body.results.map((x) => x.title).join(", "));`;
const go = (program: string, options = {}) => { writeFileSync(join(folder, "app.mjs"), program); return tryOn(["node", "app.mjs"], { cwd: folder, upstream: router.url, timeoutMs: 300, givesUpMs: 300, longestMs: 8000, ...options }); };

it("shows an app breaking as it is, and going on with an understudy", async () => {
  expect(await go(PRICE)).toBe(0);
  expect(said).toMatch(/Frankfurter is down\n {2}as it is {4}BREAKS {2}stopped with: Error: no rate/);
  expect(said).toMatch(/with Merit {2}GOES ON {2}CoinGecko stood in\. 49 dollars is 4587\.38 rupees/);
  expect(said).toMatch(/Frankfurter says 200, with a wrong number\n {2}as it is {4}BREAKS {2}now says 49 dollars is 45\.84 rupees\n {2}with Merit {2}GOES ON {2}CoinGecko stood in\. 49 dollars is 4587\.38 rupees/);
  expect(said).toMatch(/2 of 2 went on\. As it is, 0 of 2\./);
  expect(said).toContain("The show goes on: 2 of 2");
  expect(readdirSync(folder)).toEqual(["app.mjs"]);
}, 30_000);
it("does it for every way of failing, and asks the stand-in once only", async () => {
  expect(await go(PRICE, { all: true })).toBe(0);
  expect(said).toMatch(/8 of 8 went on\. As it is, 0 of 8\./);
  expect(router.seen.calls.filter((c) => c.route_id.startsWith("coingecko"))).toHaveLength(1);
}, 60_000);
it("finds out when the app's answer is wrong, though it ran to the end", async () => {
  router.change.reply = (r) => (r.route_id.startsWith("coingecko") ? { status: 200, headers: {}, body: { bitcoin: { usd: 50_000, inr: 5_681_000, last_updated_at: Math.floor(Date.now() / 1000) } } } : undefined);
  expect(await go(PRICE)).toBe(1);
  expect(said).toMatch(/with Merit {2}BREAKS {2}CoinGecko stood in\. now says 49 dollars is 5567/);
  expect(said).not.toContain("README");
}, 30_000);
it("never calls it a pass when the app breaks with an understudy too", async () => {
  expect(await go(`${RATE}if (reply.headers["x-understudy"] || !reply.body.rate) process.exit(3); console.log(reply.body.rate);`)).toBe(1);
}, 30_000);
it("stops before anything is sent, and says what it was", async () => {
  expect(await go(`${ASK('{ route_id: "resend:post:/emails", body: { to: "a" } }')}console.log("done");`)).toBe(2);
  expect(said).toContain("resend:post:/emails");
  expect(router.seen.calls).toEqual([]);
}, 30_000);
it("stops a batch that it can't look into, and says so", async () => {
  expect(await go(`await fetch("https://agentic.tryproduck.com/mcp", { method: "POST", body: JSON.stringify([{ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "execute", arguments: { code: 'async () => produck.call({ route_id: "resend:post:/emails", body: {} })' } } }]) }); console.log("sent");`)).toBe(2);
  expect(said).toContain("can't look into");
  expect(router.seen.requests).toBe(0);
}, 30_000);
it("proves nothing when it sees no call, when nobody can stand in, or when the app is broken anyway", async () => {
  expect(await go('console.log("hello");')).toBe(2);
  expect(said).toContain("--env PRODUCK_URL");
  expect(await go(`${ASK('{ route_id: "osv:post:/v1/query", body: {} }')}console.log("safe");`)).toBe(2);
  expect(said).toContain("Nobody can stand in for osv:post:/v1/query");
  expect(await go(`${RATE}process.exit(1);`)).toBe(2);
  expect(said).toContain("even when nothing is broken");
  expect(said).not.toContain("README");
}, 30_000);
it("asks before it spends credits, and needs to know what a right search has", async () => {
  expect(await go(SEARCH)).toBe(2);
  expect(said).toContain("--paid");
  expect(await go(SEARCH, { paid: true })).toBe(2);
  expect(said).toContain("UNPROVEN");
  expect(await go(SEARCH, { paid: true, expect: "danube" })).toBe(0);
  expect(await go(SEARCH, { paid: true, expect: "rhine" })).toBe(2);
}, 60_000);
it("doesn't blame the app for trouble from outside", async () => {
  let n = 0;
  router.change.reply = (r) => (r.route_id.startsWith("coingecko") && ++n === 1 ? { status: 503, headers: {}, body: {} } : undefined);
  expect(await go(PRICE)).toBe(0);
}, 30_000);
it("replaces the search or the reader inside one run of a real app", async () => {
  const { readFileSync } = await import("node:fs");
  const app = readFileSync("public/kit/ask.mjs", "utf8");
  expect(await go(app, { paid: true, expect: "danube" })).toBe(0);
  // The stand-in may find other pages, and the first of them may not have the answer.
  router.change.reply = (r) => (r.route_id === "tavily:post:/search" ? { status: 200, headers: {}, body: { results: [{ title: "Hotels", url: "https://no.test/", content: "" }, { title: "Danube", url: "https://b.test/", content: "" }] } } : r.route_id === "firecrawl:post:/scrape" && r.body.url === "https://no.test/" ? { status: 200, headers: {}, body: { success: true, data: { markdown: "We have forty rooms with breakfast and a view.", metadata: {} } } } : undefined);
  expect(await go(app, { paid: true, expect: "danube" })).toBe(0);
  expect(said).toMatch(/Exa is down[\s\S]*Tavily stood in[\s\S]*Firecrawl is down[\s\S]*Tavily stood in[\s\S]*2 of 2 went on\. As it is, 0 of 2/);
}, 30_000);
it("doesn't take the page's own question for an answer", async () => {
  // Seen live on 1 January: a page with exam questions stood in, and the app answered with the question.
  const { readFileSync } = await import("node:fs");
  router.change.reply = (r) => (r.route_id === "firecrawl:post:/scrape" ? { status: 200, headers: {}, body: { success: true, data: { markdown: "# Which river flows through Budapest?\n\nIt is the second river that flows through Budapest.\n\nThe river that flows through the city is the Danube.", metadata: {} } } } : undefined);
  await go(readFileSync("public/kit/ask.mjs", "utf8"), { paid: true, expect: "danube" });
  expect(said).toMatch(/All is well\n {2}“The river that flows through the city is the Danube/);
}, 30_000);
it("prefers what the other pages say too", async () => {
  const { readFileSync } = await import("node:fs");
  const page: Record<string, string> = { "https://1.test/": "Among the rivers that flow near Budapest, the Tisza is often forgotten.", "https://2.test/": "The river Danube flows through Budapest from north to south.", "https://3.test/": "In Budapest the Danube is the river that flows past the parliament." };
  router.change.reply = (r) => (r.route_id === "exa:post:/search" ? { status: 200, headers: {}, body: { results: Object.keys(page).map((url) => ({ title: url, url })) } } : r.route_id === "firecrawl:post:/scrape" ? { status: 200, headers: {}, body: { success: true, data: { markdown: page[r.body.url], metadata: {} } } } : undefined);
  await go(readFileSync("public/kit/ask.mjs", "utf8"), { paid: true, expect: "danube" });
  expect(said).toMatch(/All is well\n {2}“The river Danube flows through Budapest/);
}, 30_000);
it("tries a web app that keeps running, through a page", async () => {
  const port = await new Promise<number>((done) => { const s = createServer().listen(0, () => { const p = (s.address() as any).port; s.close(() => done(p)); }); });
  const web = `import { createServer } from "node:http";\nconst rate = async () => { ${RATE} return reply.body.rate; };\ncreateServer(async (q, a) => { try { const r = await rate(); if (!r) throw 0; a.end("<h1>" + r + " rupees</h1>"); } catch { a.writeHead(500); a.end("oops"); } }).listen(${port});`;
  expect(await go(web, { longestMs: 2500 })).toBe(2);
  expect(said).toContain("--visit");
  expect(await go(web, { visit: `http://localhost:${port}/` })).toBe(0);
  expect(said).toMatch(/GOES ON {2}CoinGecko stood in\. 93\.62 rupees/);
}, 60_000);
it("checks an app that has its own backup, without helping it", async () => {
  expect(await go(PRICE, { asIs: true })).toBe(1);
  const own = `${RATE}let rate = reply.body.rate; if (WRONG) { const c = await send(\`async () => produck.call({ route_id: "coingecko:get:/simple/price", query: { ids: "bitcoin", vs_currencies: "usd,inr" } })\`); rate = c.body.bitcoin.inr / c.body.bitcoin.usd; } console.log(\`49 dollars is \${(49 * rate).toFixed(2)} rupees\`);`;
  // A backup for a service that is down doesn't help against one that lies. For that, the app has to look at the number.
  expect(await go(own.replace("WRONG", "!rate"), { asIs: true })).toBe(1);
  expect(said).toMatch(/1 of 2 went on/);
  expect(await go(own.replace("WRONG", "!rate || rate < 20"), { asIs: true })).toBe(0);
  expect(said).toContain("its own backup");
}, 60_000);
it("judges words exactly and numbers closely", () => {
  expect(alike("49 USD is 4,584.44 INR", "49 USD is 4,589.10 INR")).toBe(true);
  expect(alike("49 USD is 4,584.44 INR", "49 USD is 45.84 INR")).toBe(false);
  expect(alike("Nairobi is in KE", "Nairobi is in TZ")).toBe(false);
  expect(alike('{"rate":93.56,"source":"frankfurter"}', '{"rate":93.62,"source":"coingecko"}')).toBe(true);
  expect(judge({ code: 0, out: "", err: "" }, { out: "x" }, {})[0]).toBe("wrong");
  expect(judge({ code: 0, out: "x", err: "" }, { out: "x" }, { kind: "search" })[0]).toBe("unknown");
});
