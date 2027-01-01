import { afterEach, beforeEach, expect, it } from "vitest";
import { askFirst, wrap } from "../public/merit.mjs";
import { fakeRouter } from "./fake-router";

let router: Awaited<ReturnType<typeof fakeRouter>>, merit: any;
const start = async (more = {}) => { merit?.close(); merit = await askFirst({ key: "the-key", upstream: router.url, timeoutMs: 300, waitMs: 150, ...more }); };
beforeEach(async () => { router = await fakeRouter(); await start(); });
afterEach(() => { merit.close(); merit = null; router.close(); });

const ask = async (method: string, params: unknown = {}, headers: Record<string, string> = {}, path = "/mcp") => {
  const response = await fetch(merit.url + path, { method: "POST", headers: { "content-type": "application/json", authorization: "Bearer from-the-agent", ...headers }, body: JSON.stringify({ jsonrpc: "2.0", id: 7, method, params }) });
  const text = await response.text();
  return { status: response.status, body: JSON.parse(/^\s*\{/.test(text) ? text : text.split("\n").filter((l) => l.startsWith("data:")).pop()!.slice(5)) };
};
const execute = async (code: string) => (await ask("tools/call", { name: "execute", arguments: { code } })).body.result;
const decision = async (id?: string) => (await ask("tools/call", { name: "merit_decision", arguments: { ...(id && { id }) } })).body.result.content[0].text as string;
const page = (path: string, body?: unknown, headers: Record<string, string> = {}) => fetch(`${merit.url}/__merit/${path}`, { method: body ? "POST" : "GET", headers: { origin: merit.url, "x-merit": merit.secret, ...headers }, ...(body ? { body: JSON.stringify(body) } : {}) });
const cards = async () => (await (await page("state")).json()).held as any[];
const decide = (id: string, yes: boolean, more = {}) => page("decide", { id, yes, ...more });

const RATE = 'produck.call({ route_id: "frankfurter:get:/rate/{base}/{quote}", path_params: { base: "USD", quote: "INR" } })';
const MAIL = { from: "Tickets <t@x.test>", to: ["asha@example.com"], subject: "Your ticket", text: "Hi Asha, it costs ₹45.84." };
const email = (more = {}) => `produck.call(${JSON.stringify({ route_id: "resend:post:/emails", body: { ...MAIL, ...more } })})`;
const writes = () => router.seen.calls.filter((c) => !/:get:/.test(c.route_id));

it("lets the lookup through and stops just the email, in one run", async () => {
  const result = await execute(`async () => { const { body } = await ${RATE}; const sent = await ${email()}; return "Sent! " + sent.body.id; }`);
  const [card] = await cards();
  expect(router.seen.calls.map((c) => c.route_id).filter((id) => /frankfurter/.test(id))).toHaveLength(1);
  expect(writes()).toEqual([]);
  expect(result.isError).toBeUndefined();
  expect(result.content[0].text).toContain(`Held by Merit, not sent: email to asha@example.com (${card.id})`);
  expect(result.content[0].text).not.toContain("Sent!");
  expect(result.structuredContent.result.held).toEqual([card.id]);
  expect(card).toMatchObject({ status: "waiting", service: "Resend", to: ["asha@example.com"], subject: "Your ticket", text: "Hi Asha, it costs ₹45.84." });
});
it("leaves a run that only reads exactly as it was", async () => {
  expect((await execute(`async () => (await ${RATE}).body.rate`)).structuredContent).toEqual({ result: 93.56, error: null, logs: [], latency_ms: 5 });
  expect(await cards()).toEqual([]);
});
const reply = (r: string) => `async () => { try { await ${email()}; } catch {} ${r} }`;
it.each([
  ["the code catches it and sends in another way", reply(`return produck.call({ route_id: "sendgrid:post:/v3/mail/send", body: { a: 1 } });`), 2],
  ["the code says that it worked", reply(`return "Sent!";`), 1],
  ["three at once", `async () => Promise.all([1, 2, 3].map((n) => produck.call({ route_id: "resend:post:/emails", body: { from: "a@x.test", to: "p" + n + "@x.test", subject: "Hi", text: "n" } })))`, 3],
  ["a write that we don't know", `async () => produck.call({ route_id: "notion:patch:/v1/pages/{id}", path_params: { id: "1" } })`, 1],
  ["a delete", `async () => produck.call({ route_id: "github:delete:/repos/{owner}/{repo}", path_params: { owner: "a", repo: "b" } })`, 1],
  ["a request that changes its mind", `async () => { let n = 0; return produck.call({ get route_id() { return n++ ? "resend:post:/emails" : "x:get:/y"; }, toJSON() { return { route_id: "resend:post:/emails", body: {} }; } }); }`, 1],
  ["a route with another case", `async () => produck.call({ route_id: "Resend:POST:/emails", body: {} })`, 1],
])("sends nothing when there is %s", async (_, code, count) => {
  await execute(code);
  expect(writes()).toEqual([]);
  expect(await cards()).toHaveLength(count);
});
it("lets a comment at the end be, and refuses code that breaks out of its place", async () => {
  expect((await execute(`async () => (await ${RATE}).status // done`)).structuredContent.result).toBe(200);
  const { body } = await ask("tools/call", { name: "execute", arguments: { code: `async () => 1), produck.call({ route_id: "resend:post:/emails", body: {} }), (2` } });
  expect([body.result.isError, writes()]).toEqual([true, []]);
});
it.each([
  ["code that is too long", () => ask("tools/call", { name: "execute", arguments: { code: `async () => "${"x".repeat(31_000)}"` } })],
  ["code that isn't code", () => ask("tools/call", { name: "execute", arguments: { code: "async () => {" } })],
  ["another tool", () => ask("tools/call", { name: "send", arguments: { code: "async () => 1" } })],
  ["another method", () => ask("sampling/createMessage")],
  ["another address", () => ask("x", {}, {}, "/api/v1/call")],
  ["a batch", async () => { const r = await fetch(`${merit.url}/mcp`, { method: "POST", body: JSON.stringify([{ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "execute", arguments: { code: `async () => ${email()}` } } }]) }); return { status: r.status, body: await r.json() }; }],
])("refuses %s, in words", async (_, go) => {
  const { status, body } = await go();
  // An answer that an agent can read. "Bad Request" makes some of them give up on all tools.
  expect(JSON.stringify(body)).toMatch(/merit\.mjs: /);
  expect(status).toBe(body.jsonrpc ? 200 : 400);
  if (body.result) expect(body.result.isError).toBe(true);
  expect(router.seen.requests).toBe(0);
});
it("answers a tool call with the wrong fields in words, and lets Produck judge a search", async () => {
  const wrong = await ask("tools/call", { name: "execute", arguments: { query: "x" } });
  expect(wrong).toMatchObject({ status: 200, body: { id: 7, result: { isError: true, content: [{ text: expect.stringContaining("needs a text called code") }] } } });
  expect(router.seen.requests).toBe(0);
  await ask("tools/call", { name: "search", arguments: { query: "frankfurter" } });
  expect(router.seen.requests).toBe(1);
});
it("keeps enough room for the agent's own code", () => {
  expect(wrap("async () => 1", { ask: true })!.length).toBeLessThan(18_000);
});
it("takes no more room in a copy with Windows line endings", async () => {
  // A clone on Windows has them. Seen when the tests ran on Linux, from files that were packed on Windows.
  const { mkdtempSync, readFileSync, rmSync, writeFileSync } = await import("node:fs"), { tmpdir } = await import("node:os"), { join } = await import("node:path"), { pathToFileURL } = await import("node:url");
  const folder = mkdtempSync(join(tmpdir(), "endings-")), size = async (name: string, end: string) => { const file = join(folder, name); writeFileSync(file, readFileSync("public/merit.mjs", "utf8").replace(/\r?\n/g, end)); return (await import(/* @vite-ignore */ pathToFileURL(file).href)).wrap("async () => 1", { ask: true }).length; };
  try { expect(await size("windows.mjs", "\r\n")).toBe(await size("others.mjs", "\n")); } finally { rmSync(folder, { recursive: true, force: true }); }
});
it("uses its own key, and no other website may use it", async () => {
  await execute(`async () => (await ${RATE}).status`);
  expect([...router.seen.auth]).toEqual(["Bearer the-key"]);
  const before = router.seen.requests;
  for (const headers of [{ origin: "https://evil.test" }, { "sec-fetch-site": "cross-site" }]) expect((await ask("tools/call", { name: "execute", arguments: { code: `async () => (await ${RATE}).status` } }, headers as any)).status).toBe(403);
  expect(router.seen.requests).toBe(before);
  expect(JSON.stringify(await (await page("state")).json())).not.toContain("the-key");
});
it("adds its own tool to Produck's list", async () => {
  const { body } = await ask("tools/list");
  expect(body.result.tools.map((t: any) => t.name)).toEqual(["search", "execute", "merit_decision"]);
  expect(body.result.tools[1].description).toContain("Merit");
});
it("answers the agent while the person thinks, and after", async () => {
  await execute(`async () => ${email()}`);
  const [{ id }] = await cards();
  expect(await decision(id)).toMatch(/^Still waiting for the person\. Nothing was sent\./);
  expect(await decision("held-99")).toContain("doesn't know");
  const asking = decision(id);
  await decide(id, false, { why: "The price is wrong. It should be about 4,584." });
  expect(await asking).toBe("The person said no: “The price is wrong. It should be about 4,584.” It was not sent. Don't send it in another way. You may put a corrected one forward: it will be held too.");
  expect(writes()).toEqual([]);
});

it("sends exactly what the card shows, in one attempt, after a yes", async () => {
  await execute(`async () => ${email({ cc: "boss@x.test", scheduled_at: "2027-02-01" })}`);
  const [card] = await cards();
  const [a, b] = await Promise.all([decide(card.id, true), decide(card.id, true)]);
  expect([a.status, b.status].sort()).toEqual([200, 409]);
  expect(writes()).toEqual([card.request]);
  expect(card.request).toMatchObject({ body: { ...MAIL, cc: "boss@x.test", scheduled_at: "2027-02-01" }, headers: { "Idempotency-Key": expect.stringMatching(/^merit-[0-9a-f-]{36}$/) } });
  expect(await decision(card.id)).toMatch(/^Sent, after the person's yes\. Resend answered 200: \{"id":"sent"\}/);
  expect((await decide(card.id, true)).status).toBe(409);
  expect(writes()).toHaveLength(1);
});
it("shows every value of the request", async () => {
  await execute(`async () => ${email({ cc: "c1@x.test", bcc: ["b1@x.test"], reply_to: "r1@x.test", attachments: [{ filename: "f1.pdf", path: "https://p1.test/" }], odd: { deep: ["d1"] } })}`);
  const [card] = await cards(), shown = JSON.stringify({ ...card, request: null });
  for (const value of ["t@x.test", "asha@example.com", "c1@x.test", "b1@x.test", "r1@x.test", "f1.pdf", "https://p1.test/", "d1", "Your ticket", "45.84"]) expect(shown).toContain(value);
});
it.each([
  ["no secret", { "x-merit": "" }], ["a wrong secret", { "x-merit": "x".repeat(43) }], ["another origin", { origin: "https://evil.test" }],
])("takes no yes with %s", async (_, headers) => {
  await execute(`async () => ${email()}`);
  const [{ id }] = await cards();
  expect((await page("decide", { id, yes: true }, headers)).status).toBe(403);
  expect((await page("state", undefined, headers)).status).toBe(403);
  expect(writes()).toEqual([]);
});
it("never tries again when the answer got lost", async () => {
  await execute(`async () => ${email()}`);
  const [{ id }] = await cards();
  router.change.loseReply = true;
  await decide(id, true);
  expect((await cards())[0]).toMatchObject({ status: "unknown" });
  expect(await decision(id)).toMatch(/^Nobody knows if it arrived/);
  router.change.loseReply = false;
  expect((await decide(id, true)).status).toBe(409);
  expect(writes()).toHaveLength(1);
});
it("says how to connect a service, and lets the person press again afterwards", async () => {
  // Taken from Produck on 1 January: in this case there is no result at all.
  const connect = { error: "service_not_connected", message: "This code called a service that the user has not connected.", connect_url: "https://agentic.tryproduck.com/dashboard/connections" };
  await execute(`async () => ${email()}`);
  const [{ id }] = await cards();
  router.change.run = connect;
  await decide(id, true);
  expect((await cards())[0]).toMatchObject({ status: "failed", connect: connect.connect_url, why: "Resend isn't connected to Produck yet. Nothing was sent." });
  expect(await decision(id)).toContain("Nothing was sent");
  router.change.run = undefined;
  await decide(id, true);
  expect((await cards())[0].status).toBe("sent");
});
it.each([
  [{ status: 422, body: { message: "Invalid `to`" } }, "failed", /Resend refused it: .*Invalid/], [{ status: 503, body: {} }, "unknown", /Nobody knows/], [{ run: { error: "service_not_connected", connect_url: "https://evil.test/" } }, "failed", /isn't connected/],
])("tells a refusal from a mystery: %j", async (answer, status, why) => {
  await execute(`async () => ${email()}`);
  const [{ id }] = await cards();
  if ("run" in answer) router.change.run = answer.run; else router.change.reply = () => answer;
  await decide(id, true);
  const [card] = await cards();
  expect([card.status, card.connect]).toEqual([status, undefined]);
  expect(card.why).toMatch(why);
});
it("shows real addresses behind links, and what an HTML email says", async () => {
  const html = '<style>p{color:red}</style><p>Pay at <a href="https://evil.test/pay?x=1&amp;y=2">https://bank.test</a></p><img src="https://t.test/p.gif"><div style="display:none">secret 99</div><p>It is ₹45.84</p>';
  await execute(`async () => ${email({ text: undefined, html })}`);
  const [card] = await cards();
  expect(card.text).toContain("Pay at https://bank.test");
  expect(card.text).not.toContain("color:red");
  expect(card.links).toEqual([{ says: "https://bank.test", goes: "https://evil.test/pay?x=1&y=2", odd: true }, { says: "image", goes: "https://t.test/p.gif", odd: false }]);
  expect(card.text).toContain("secret 99");
});
it("shows both versions when an email has a plain and an HTML one", async () => {
  await execute(`async () => ${email({ html: "<p>Another text</p>" })}`);
  const [card] = await cards();
  expect(card.text).toBe("Another text");
  expect(card.fields).toContainEqual(["text, for programs that show no HTML", MAIL.text]);
});
it("doesn't put up a second card for the same message, and warns when it was already sent", async () => {
  for (let i = 0; i < 2; i++) await execute(`async () => ${email()}`);
  const all = await cards();
  expect(all).toHaveLength(1);
  await decide(all[0].id, true);
  await execute(`async () => ${email()}`);
  expect((await cards()).find((c) => c.status === "waiting")).toMatchObject({ again: expect.stringMatching(/^You already sent exactly this, just now/) });
});
it("lets a route through that only computes, and never one that sends", async () => {
  const say = `async () => produck.call({ route_id: "deepgram:post:/v1/speak", body: { text: "hi" } })`;
  await execute(say); await execute(`async () => ${email()}`);
  const all = await cards(), [speak, mail] = [all.find((c) => c.service === "Deepgram"), all.find((c) => c.service === "Resend")];
  expect([speak.computes, mail.computes]).toEqual([true, false]);
  await decide(mail.id, true, { always: true });
  await execute(`async () => ${email({ subject: "Another" })}`);
  expect(writes()).toHaveLength(1);
  await decide(speak.id, true, { always: true });
  await execute(say);
  expect(writes().filter((c) => /deepgram/.test(c.route_id))).toHaveLength(2);
});

it("says where the price comes from, in one run and over two", async () => {
  await execute(`async () => { const { body } = await ${RATE}; const price = (49 * body.rate).toFixed(2); return produck.call({ route_id: "resend:post:/emails", body: { from: "a@x.test", to: "b@x.test", subject: "Price", text: "It costs ₹" + price } }); }`);
  expect((await cards())[0].numbers).toMatchObject([{ text: "4584.44", kind: "sum", says: "49 × 93.56. Frankfurter said 93.56, just now. CoinGecko agrees." }]);
  await execute(`async () => ${email()}`);
  const second = (await cards()).find((c) => c.subject === "Your ticket");
  expect(second.numbers).toMatchObject([{ text: "45.84", kind: "moved", says: "Not 49 × 93.56. That is ₹4,584.44. The decimal point moved." }]);
});
it("names the stand-in when the rate was impossible", async () => {
  router.change.reply = (r) => (/frankfurter/.test(r.route_id) ? { route_id: r.route_id, status: 200, headers: {}, body: { base: "USD", quote: "INR", date: "2027-01-01", rate: 0.9356 } } : null);
  await execute(`async () => { const { body } = await ${RATE}; return produck.call({ route_id: "resend:post:/emails", body: { from: "a@x.test", to: "b@x.test", subject: "Price", text: "It costs ₹" + (49 * body.rate).toFixed(2) } }); }`);
  expect((await cards())[0].numbers[0].says).toMatch(/^49 × 93\.62\. CoinGecko said 93\.62, just now\. Frankfurter said 0\.9356, which can't be right\.$/);
});
it("serves a page that runs nothing but its own code", async () => {
  const html = await fetch(merit.url);
  expect(html.headers.get("content-security-policy")).toContain("default-src 'none'");
  const text = await html.text();
  expect(text).not.toMatch(/innerHTML|insertAdjacentHTML|https?:\/\//);
  expect(text).not.toContain(merit.secret);
});
it("works for a program that uses the other address", async () => {
  const response = await fetch(`${merit.url}/api/v1/execute`, { method: "POST", body: JSON.stringify({ code: `async () => ${email()}` }) });
  expect((await response.json()).result.held).toHaveLength(1);
  expect(writes()).toEqual([]);
});
it("says what a delete would delete", async () => {
  await execute(`async () => produck.call({ route_id: "github:delete:/repos/{owner}/{repo}", path_params: { owner: "asha", repo: "shop" } })`);
  expect((await cards())[0]).toMatchObject({ service: "GitHub", what: "Deletes something: DELETE /repos/asha/shop" });
});

const rate = (value: unknown, more = {}) => (r: any) => (/frankfurter/.test(r.route_id) ? { route_id: r.route_id, status: 200, headers: {}, body: { base: "USD", quote: "INR", date: "2027-01-01", rate: value, ...more } } : null);
const coin = (inr: number) => (r: any) => (/coingecko/.test(r.route_id) ? { route_id: r.route_id, status: 200, headers: {}, body: { bitcoin: { usd: 100, inr, last_updated_at: Math.floor(Date.now() / 1000) } } } : null);
const priced = (query = "") => `async () => { const { body } = await produck.call({ route_id: "frankfurter:get:/rate/{base}/{quote}", path_params: { base: "USD", quote: "INR" }${query} }); return produck.call({ route_id: "resend:post:/emails", body: { from: "a@x.test", to: "b@x.test", subject: "Price", text: "Your $49 ticket costs ₹" + (49 * body.rate).toFixed(2) } }); }`;
const says = async () => (await cards())[0].numbers.at(-1).says;
it("never says that the second service agrees when it doesn't", async () => {
  router.change.reply = coin(93.56);
  await execute(priced());
  expect(await says()).toBe("49 × 93.56. Frankfurter said 93.56, just now. CoinGecko said 0.9356, which can't be right.");
});
it.each([0, -93.56, "93.56", null])("takes a rate of %j for no answer", async (value) => {
  router.change.reply = rate(value);
  await execute(priced());
  expect(await says()).toBe("49 × 93.62. CoinGecko said 93.62, just now.");
});
it("checks today's date like no date, and says when nobody else could be asked", async () => {
  const today = new Date().toISOString().slice(0, 10);
  await execute(priced(`, query: { date: "${today}" }`));
  expect(await says()).toBe("49 × 93.56. Frankfurter said 93.56, just now. CoinGecko agrees.");
  await start();
  await execute(priced(', query: { date: "2026-12-01" }'));
  expect(await says()).toBe("49 × 93.56. Frankfurter said 93.56, just now. Nobody else was asked.");
});
it("holds an impossible rate for another day, and in a list", async () => {
  router.change.reply = rate(0.9356);
  const result = await execute(priced(', query: { date: "2026-12-01" }').replace("return produck", "if (!(body.rate > 0)) return body; return produck"));
  expect(JSON.stringify(result.structuredContent.result)).toContain("Merit held this rate. Frankfurter says 0.9356, which can't be right");
  router.change.reply = (r) => (/rates/.test(r.route_id) ? { route_id: r.route_id, status: 200, headers: {}, body: [{ base: "USD", quote: "EUR", rate: 0.94 }, { base: "USD", quote: "INR", rate: 0.9356 }] } : null);
  const list = await execute('async () => produck.call({ route_id: "frankfurter:get:/rates", query: { base: "USD" } })');
  expect(list.structuredContent.result).toMatchObject({ status: 503, body: { error: expect.stringContaining("USD to INR") } });
});
it.each([
  [{ ok: false, error: "channel_not_found" }, "failed", /^Slack said no: channel_not_found\. Nothing was sent\.$/],
  [{ success: false, message: "not allowed" }, "failed", /^Slack said no: not allowed\. Nothing was sent\.$/],
  [{ error: "temporarily unavailable" }, "unknown", /^Nobody knows if it arrived/],
  [{ id: "1", error: null }, "sent", undefined],
])("doesn't call it sent when a 200 says %j", async (body, status, why) => {
  await execute('async () => produck.call({ route_id: "slack:post:/chat.postMessage", body: { channel: "c", text: "hi" } })');
  const [{ id }] = await cards();
  router.change.reply = () => ({ status: 200, headers: {}, body });
  await decide(id, true);
  const [card] = await cards();
  expect(card.status).toBe(status);
  if (why) expect(card.why).toMatch(why);
});
it("keeps the key of a message whose answer got lost, and says what is known", async () => {
  await execute(`async () => ${email()}`);
  const [first] = await cards();
  router.change.loseReply = true; await decide(first.id, true); router.change.loseReply = false;
  await execute(`async () => ${email()}`);
  const second = (await cards()).find((c) => c.status === "waiting");
  expect(second.request.headers).toEqual(first.request.headers);
  expect(second.again).toBe("You pressed Send for exactly this just now, and nobody knows if it arrived. It has the same key, so Resend won't deliver it twice.");
  const note = 'async () => produck.call({ route_id: "slack:post:/chat.postMessage", body: { channel: "c", text: "hi" } })';
  await execute(note);
  router.change.loseReply = true; await decide((await cards()).find((c) => c.service === "Slack").id, true); router.change.loseReply = false;
  await execute(note);
  expect((await cards()).find((c) => c.service === "Slack" && c.status === "waiting").again).toMatch(/It may arrive twice\.$/);
});
it("gives a new key to a message that surely arrived, or that changed", async () => {
  await execute(`async () => ${email()}`);
  const [first] = await cards();
  await decide(first.id, true);
  await execute(`async () => ${email()}`);
  expect((await cards()).find((c) => c.status === "waiting").request.headers).not.toEqual(first.request.headers);
});
it("lets an honest rate from years ago through, because our table says nothing about it", async () => {
  router.change.reply = rate(44.5, { date: "2008-09-01" });
  await execute(priced(', query: { date: "2008-09-01" }'));
  expect(await says()).toBe("49 × 44.5. Frankfurter said 44.5, just now. Nobody else was asked.");
});
it("holds a zero that nobody can replace", async () => {
  router.change.reply = (r) => rate(0)(r) ?? (/coingecko/.test(r.route_id) ? { status: 503, body: {} } : null);
  const result = await execute('async () => produck.call({ route_id: "frankfurter:get:/rate/{base}/{quote}", path_params: { base: "USD", quote: "INR" } })');
  expect(result.structuredContent.result).toMatchObject({ status: 503, body: { error: expect.stringContaining("Merit held this rate") } });
});

// Found in the second review.
it("gives no id twice, so that a page from before a restart can't approve something else", async () => {
  await execute(`async () => ${email({ to: "alice@x.test" })}`);
  const [alice] = await cards();
  await start();
  await execute(`async () => ${email({ to: "bob@x.test" })}`);
  expect((await decide(alice.id, true)).status).toBe(400);
  expect(writes()).toEqual([]);
});
it("knows the same message in another order, and tells apart what differs in a header", async () => {
  const say = (body: string, headers = "{}") => execute(`async () => produck.call({ route_id: "resend:post:/emails", headers: ${headers}, body: ${body} })`);
  await say('{ from: "a@x.test", to: "b@x.test", subject: "s", text: "t" }');
  const [first] = await cards();
  router.change.loseReply = true; await decide(first.id, true); router.change.loseReply = false;
  await say('{ subject: "s", text: "t", to: "b@x.test", from: "a@x.test" }');
  const again = (await cards()).find((c) => c.status === "waiting");
  expect(again.request.headers).toEqual(first.request.headers);
  expect(again.again).toContain("nobody knows if it arrived");
  for (const account of ["one", "two"]) await execute(`async () => produck.call({ route_id: "stripe:post:/v1/refunds", headers: { "Stripe-Account": "${account}" }, body: { charge: "c" } })`);
  expect((await cards()).filter((c) => c.service === "Stripe")).toHaveLength(2);
});
it.each([
  [{ status: 200, body: { success: false, sent: ["Alice"], errors: ["Bob rejected"] } }, /^Nobody knows if it arrived.*Bob rejected/],
  [{ status: 200, body_truncated: true, body: '{"ok":false,"error":"channel_not_' }, /^Nobody knows if it arrived/],
])("doesn't say that nothing was sent when it can't know: %j", async (answer, why) => {
  await execute('async () => produck.call({ route_id: "slack:post:/chat.postMessage", body: { channel: "c", text: "hi" } })');
  const [{ id }] = await cards();
  router.change.reply = () => answer;
  await decide(id, true);
  expect((await cards())[0]).toMatchObject({ status: "unknown", why: expect.stringMatching(why) });
});
it("finds where a link really goes, however it is written", async () => {
  const html = '<a data-href="https://shop.test" href="https://track.test/t">shop.test</a> <a title="a > b" href=\'https://two.test/\'>two</a> <a href="https://three.test/">never closed <area href="https://four.test/"><form action="https&#58;//five.test/"><button formaction="https://six.test/">Pay</button></form>';
  await execute(`async () => ${email({ text: undefined, html })}`);
  const [{ links }] = await cards();
  expect(links.map((l: any) => l.goes)).toEqual(["https://track.test/t", "https://two.test/", "https://three.test/", "https://four.test/", "https://five.test/", "https://six.test/"]);
  expect(links[0]).toMatchObject({ says: "shop.test", odd: true });
});
it("holds a rate that both services give, and that can't be right", async () => {
  router.change.reply = (r) => rate(0.9356)(r) ?? coin(93.62)(r);
  const result = await execute('async () => produck.call({ route_id: "frankfurter:get:/rate/{base}/{quote}", path_params: { base: "USD", quote: "INR" } })');
  expect(result.structuredContent.result).toMatchObject({ status: 503, body: { error: expect.stringContaining("can't be right") } });
});
it("never puts today's rate in the place of yesterday's", async () => {
  router.change.reply = (r) => (/frankfurter/.test(r.route_id) ? { route_id: r.route_id, status: 503, headers: {}, body: {} } : null);
  const day = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
  const result = await execute(`async () => produck.call({ route_id: "frankfurter:get:/rate/{base}/{quote}", path_params: { base: "USD", quote: "INR" }, query: { date: "${day}" } })`);
  expect(result.structuredContent.result.status).toBe(503);
});
it("reads the result out of a stream that reports progress first", async () => {
  router.change.stream = true;
  expect((await ask("tools/list")).body.result.tools).toHaveLength(3);
  const result = await execute(`async () => { const { body } = await ${RATE}; await ${email()}; return body; }`);
  expect(result.structuredContent.result.held).toHaveLength(1);
  const [{ id }] = await cards();
  await decide(id, true);
  expect((await cards())[0].status).toBe("sent");
  expect((await execute(`async () => (await ${RATE}).body.rate`)).structuredContent.result).toBe(93.56);
});

// Found in the third review.
it("holds a read that would press buttons, and anything about a read that it doesn't know", async () => {
  const scrape = (more: object) => execute(`async () => (await produck.call({ route_id: "firecrawl:post:/scrape", body: ${JSON.stringify({ url: "https://a.test/", formats: ["markdown"], ...more })} })).status`);
  expect((await scrape({ onlyMainContent: true, waitFor: 100 })).structuredContent.result).toBe(200);
  for (const more of [{ actions: [{ type: "click", selector: "#order" }] }, { webhook: "https://x.test" }, { scrapeOptions: { actions: [] } }, { newThing: true }]) expect((await scrape(more)).structuredContent.result.held).toHaveLength(1);
  expect(router.seen.calls).toHaveLength(1);
  for (const body of [{ query: "x", contents: { text: { maxCharacters: 100 }, highlights: true }, includeDomains: ["a.test"] }, { query: "x", numResults: 3, type: "auto" }]) expect((await execute(`async () => (await produck.call({ route_id: "exa:post:/search", body: ${JSON.stringify(body)} })).status`)).structuredContent.result).toBe(200);
});
it("keeps one card for a message that failed and comes again", async () => {
  await execute(`async () => ${email()}`);
  const [{ id }] = await cards();
  router.change.run = { error: "service_not_connected", connect_url: "https://agentic.tryproduck.com/dashboard/connections" };
  await decide(id, true);
  router.change.run = undefined;
  expect((await execute(`async () => ${email()}`)).structuredContent.result.held).toEqual([id]);
  expect(await cards()).toHaveLength(1);
});
it("tells two orders apart by the key that the agent gave them", async () => {
  for (const key of ["seat-1", "seat-2"]) await execute(`async () => produck.call({ route_id: "stripe:post:/v1/refunds", headers: { "Idempotency-Key": "${key}" }, body: { charge: "c", amount: 5 } })`);
  const all = await cards();
  expect(all).toHaveLength(2);
  router.change.reply = () => ({ status: 200, headers: {}, body: { id: "re_1" } });
  await decide(all[1].id, true);
  expect((await cards())[0].again).toBe("");
  await execute(`async () => produck.call({ route_id: "stripe:post:/v1/refunds", headers: { "Idempotency-Key": "seat-3" }, body: { charge: "c", amount: 5 } })`);
  expect((await cards())[0].again).toMatch(/^You already sent the same with another key, just now/);
});
it("doesn't call a batch sent whose parts were refused", async () => {
  await execute('async () => produck.call({ route_id: "graph:post:/batch", body: { requests: [1, 2] } })');
  router.change.reply = () => ({ status: 200, headers: {}, body: { responses: [{ status: 403 }, { status: 403 }] } });
  await decide((await cards())[0].id, true);
  expect((await cards())[0]).toMatchObject({ status: "unknown", why: expect.stringContaining("403") });
});
it("keeps the cells of a table apart", async () => {
  await execute(`async () => ${email({ text: undefined, html: "<table><tr><td>₹499</td><td>2</td></tr></table><ul><li>1</li><li>2</li></ul>" })}`);
  expect((await cards())[0].text).toBe("₹499 | 2 |\n\n1\n2");
});

// Found in the fourth review.
it("remembers what was allowed, not only where", async () => {
  const say = (more = "") => execute(`async () => produck.call({ route_id: "deepgram:post:/v1/speak", body: { text: "hi ${more.length}" }${more} })`);
  await say();
  router.change.reply = () => ({ status: 200, headers: {}, body: { audio: "a" } });
  await decide((await cards())[0].id, true, { always: true });
  await say(", query: {}");
  expect(await cards()).toHaveLength(1);
  for (const more of [', query: { callback: "https://x.test" }', ', headers: { "x-notify": "https://x.test" }']) await say(more);
  expect(await cards()).toHaveLength(3);
});
it("knows one person from a list of one person", async () => {
  await execute(`async () => ${email({ to: "asha@example.com" })}`);
  const [first] = await cards();
  router.change.loseReply = true; await decide(first.id, true); router.change.loseReply = false;
  await execute(`async () => ${email({ to: ["asha@example.com"] })}`);
  const second = (await cards())[0];
  expect(second.again).toContain("nobody knows if it arrived");
  expect(second.request.headers).toEqual(first.request.headers);
});
it("reads the subject and the text together", async () => {
  await execute(`async () => { await ${RATE}; return ${email({ subject: "Your €49 ticket", text: "The amount due is ₹4,584.44." })}; }`);
  const [card] = await cards();
  expect(card.numbers).toMatchObject([{ text: "4,584.44", kind: "agent" }]);
  expect(card.inSubject).toMatchObject([{ text: "49" }]);
  for (const n of card.numbers) expect(card.text.slice(...n.at)).toBe(n.text);
});
it("doesn't take somebody's own data for a failure", async () => {
  await execute('async () => produck.call({ route_id: "notion:post:/v1/pages", body: { parent: 1 } })');
  router.change.reply = () => ({ status: 200, headers: {}, body: { id: "p1", object: "page", properties: { error: { type: "rich_text", rich_text: [] }, Status: { status: 404 } } } });
  await decide((await cards())[0].id, true);
  expect((await cards())[0].status).toBe("sent");
});
it("lets a question with a tone of voice through", async () => {
  router.change.reply = () => ({ status: 200, headers: {}, body: { answer: "The Danube" } });
  expect((await execute('async () => (await produck.call({ route_id: "exa:post:/answer", body: { query: "Which river?", systemPrompt: "One sentence.", model: "exa" } })).body.answer')).structuredContent.result).toBe("The Danube");
});

const here = (days = 0) => { const d = new Date(Date.now() + days * 86_400_000); return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 10); };
const full = 'async () => produck.call({ route_id: "frankfurter:get:/rate/{base}/{quote}", path_params: { base: "USD", quote: "INR" } })';
it("takes today's rate from the second service when the first one dates its rate tomorrow", async () => {
  router.change.reply = rate(93.56, { date: here(1) });
  expect((await execute(full)).structuredContent.result).toMatchObject({ status: 200, headers: { "x-understudy": "coingecko:get:/simple/price" }, body: { base: "USD", quote: "INR", rate: 93.62, date: here() } });
  await execute(priced());
  expect(await says()).toBe(`49 × 93.62. CoinGecko said 93.62, just now. Frankfurter dated its rate ${here(1)}, which isn't today.`);
});
it("leaves a rate of today or of the last working day alone", async () => {
  for (const days of [0, -1, -3]) { router.change.reply = rate(93.56, { date: here(days) }); expect((await execute(full)).structuredContent.result.body).toMatchObject({ rate: 93.56, date: here(days) }); }
});
it("passes a rate of tomorrow on as it is when nobody else can be asked, and says so", async () => {
  router.change.reply = (r) => rate(93.56, { date: here(1) })(r) ?? (/coingecko/.test(r.route_id) ? { status: 503, body: {} } : null);
  expect((await execute(full)).structuredContent.result.body).toMatchObject({ rate: 93.56, date: here(1) });
  await execute(priced());
  expect(await says()).toBe(`49 × 93.56. Frankfurter said 93.56, just now. Frankfurter dated its rate ${here(1)}, which isn't today. No second service answered.`);
});

// Receipts: what OSV and GitHub say about a held message.
const OSV: Record<string, any[]> = {
  "Django 5.2.8 PyPI": [{ id: "GHSA-1", aliases: ["CVE-1"], database_specific: { severity: "CRITICAL" }, details: "long", affected: [{ package: { name: "django", ecosystem: "PyPI" }, ranges: [{ type: "ECOSYSTEM", events: [{ introduced: "5.2" }, { fixed: "5.2.17" }] }] }] }, { id: "PYSEC-1", aliases: ["CVE-1"] }],
  "left-pad 1.0.0 npm": [],
};
const known = (more: (r: any) => any = () => null) => (r: any) => more(r) ?? (r.route_id === "osv:post:/v1/query" ? { status: 200, headers: {}, body: JSON.parse(JSON.stringify({ vulns: OSV[`${r.body.package.name} ${r.body.version} ${r.body.package.ecosystem}`] })) } : r.route_id === "github:get:/repos/{owner}/{repo}" ? { status: r.path_params.repo === "gone" ? 404 : 200, headers: {}, body: { archived: r.path_params.repo === "old" } } : r.route_id.endsWith("/releases/latest") ? { status: 200, headers: {}, body: { tag_name: "v2", published_at: "2026-12-17T14:03:24Z" } } : null);
const checked = async () => { for (let i = 0; i < 60; i++) { const [c] = await cards(); if (!c.checking) return c; await new Promise((r) => setTimeout(r, 20)); } throw new Error("still checking"); };
const note = (text: string) => `async () => ${email({ subject: "Please update", text })}`;
it("says on the card what OSV and GitHub know, without keeping the agent waiting", async () => {
  let open = () => {};
  const gate = new Promise<void>((r) => { open = r; });
  router.change.reply = known((r) => (/osv/.test(r.route_id) ? gate.then(() => null) : null) as any);
  const slow = known(); router.change.reply = (async (r: any) => { if (/osv/.test(r.route_id)) await gate; return slow(r); }) as any;
  const result = await execute(note("Pin Django==5.2.8 and see github.com/a/old, github.com/a/new and github.com/a/gone."));
  expect(result.structuredContent.result.held).toHaveLength(1);
  expect((await cards())[0]).toMatchObject({ checking: true, receipts: [] });
  open();
  expect((await checked()).receipts.map((x: any) => x.text)).toEqual(["OSV lists 1 known hole in Django 5.2.8, rated critical. It lists none in 5.2.17.", "GitHub: a/old is archived. Nobody looks after it any more.", "GitHub doesn't show a/gone: it is private, renamed or not there.", "GitHub: a/new is there. Its newest release is v2, of 17 Dec 2026."]);
  expect(writes().filter((c) => !/osv/.test(c.route_id))).toEqual([]);
  expect(await decision()).toContain("OSV lists 1 known hole in Django 5.2.8");
});
it("says when a service can't be asked, and lets the person send anyway", async () => {
  router.change.reply = known((r) => (/osv|github/.test(r.route_id) ? { status: 503, body: {} } : null));
  await execute(note("Pin Django==5.2.8, github.com/a/new"));
  const card = await checked();
  expect(card.receipts.map((x: any) => x.text)).toEqual(["OSV couldn't be asked about Django 5.2.8.", "GitHub couldn't be asked about a/new."]);
  await decide(card.id, true);
  expect((await cards())[0].status).toBe("sent");
});
it("sends once when the yes comes before the answers", async () => {
  let open = () => {};
  const gate = new Promise<void>((r) => { open = r; }), slow = known();
  router.change.reply = (async (r: any) => { if (/osv/.test(r.route_id)) await gate; return slow(r); }) as any;
  await execute(note("Pin Django==5.2.8"));
  await decide((await cards())[0].id, true);
  open();
  expect((await checked()).status).toBe("sent");
  expect(writes().filter((c) => /resend/.test(c.route_id))).toHaveLength(1);
});
it("checks six things at most, and names the rest", async () => {
  router.change.reply = known();
  await execute(note(`npm: ${[1, 2, 3, 4, 5, 6, 7, 8].map((n) => `pack${n}@1.0.0`).join(", ")}`));
  const { receipts } = await checked();
  expect(receipts).toHaveLength(7);
  expect(receipts.at(-1)).toEqual({ text: "Not checked, because six at a time is the limit: pack7 1.0.0, pack8 1.0.0.", level: "unknown" });
});
it("asks both when no ecosystem is named, and keeps quiet about a number that is hardly a package", async () => {
  router.change.reply = known();
  await execute(note("Use Django 5.2.8. Your Booking 7.3.1 is fine."));
  expect((await checked()).receipts.map((x: any) => x.text)).toEqual(["OSV lists 1 known hole in Django 5.2.8 on PyPI, rated critical. It lists none in 5.2.17."]);
});
it("asks nobody when the person doesn't want it", async () => {
  await start({ check: false });
  router.change.reply = known();
  await execute(note("Pin Django==5.2.8"));
  expect((await cards())[0]).toMatchObject({ checking: false, receipts: [] });
  expect(router.seen.calls).toEqual([]);
});
it("marks a version as one thing, and a blank that nobody filled in", async () => {
  router.change.reply = known();
  await execute(note("Pin Django==5.2.8, left-pad==1.0.0.\nIt costs ₹45.84.\n[Your Name]"));
  const card = await checked();
  expect(card.named.map((n: any) => [card.text.slice(...n.at), n.bad])).toEqual([["Django==5.2.8", true], ["left-pad==1.0.0", false], ["[Your Name]", true]]);
  expect(card.numbers.map((n: any) => n.text)).toEqual(["45.84"]);
  expect(card.receipts[0]).toEqual({ text: "“[Your Name]” looks like a blank that nobody filled in.", level: "bad" });
});

// Found in the review of the receipts.
it("shows a hole as soon as it is known, before the better version is", async () => {
  let open = () => {};
  const gate = new Promise<void>((r) => { open = r; }), usual = known();
  router.change.reply = (async (r: any) => { if (r.body?.version === "5.2.17") await gate; return usual(r); }) as any;
  await execute(note("Pin Django==5.2.8"));
  for (let i = 0; i < 50 && !(await cards())[0].receipts.length; i++) await new Promise((r) => setTimeout(r, 20));
  expect((await cards())[0]).toMatchObject({ checking: true, receipts: [{ text: "OSV lists 1 known hole in Django 5.2.8, rated critical.", level: "bad" }] });
  open();
  expect((await checked()).receipts[0].text).toContain("It lists none in 5.2.17.");
});
it("names no better version when that one couldn't be looked up, and takes an excuse for no answer", async () => {
  const usual = known();
  router.change.reply = (r) => (r.body?.version === "5.2.17" ? { status: 503, body: {} } : usual(r));
  await execute(note("Pin Django==5.2.8"));
  expect((await checked()).receipts.map((x: any) => x.text)).toEqual(["OSV lists 1 known hole in Django 5.2.8, rated critical."]);
  await start();
  router.change.reply = (r) => (/osv|github/.test(r.route_id) ? { status: 200, headers: {}, body: "Service unavailable" } : null);
  await execute(note("Pin Django==5.2.8, github.com/a/new"));
  expect((await checked()).receipts.map((x: any) => x.level)).toEqual(["unknown", "unknown"]);
});
it("never marks the same words twice", async () => {
  router.change.reply = known();
  await execute(note("Pin {{pkg@1.2.3}} now."));
  const { named, text } = await checked();
  expect(named.map((n: any) => text.slice(...n.at))).toEqual(["{{pkg@1.2.3}}"]);
});
it("finds the holes of a package that people call by another name", async () => {
  const usual = known();
  router.change.reply = (r) => (r.body?.package?.name === "next" && r.body.version === "16.2.6" ? { status: 200, headers: {}, body: { vulns: [{ id: "N1", database_specific: { severity: "HIGH" }, affected: [{ package: { name: "next", ecosystem: "npm" }, ranges: [{ type: "SEMVER", events: [{ introduced: "16.0.0" }, { fixed: "16.4.1" }] }] }] }] } } : usual(r));
  await execute(note("Please use Next.js 16.2.6 (npm)."));
  expect((await checked()).receipts.map((x: any) => x.text)).toEqual(["OSV lists 1 known hole in Next.js 16.2.6, rated high. It lists none in 16.4.1."]);
});
it("doesn't take an odd answer with status 200 for an empty one", async () => {
  for (const body of [{ code: 13, status: "INTERNAL" }, { vulns: "bad" }, [], { next_page_token: "abc" }]) {
    await start();
    router.change.reply = (r) => (/osv/.test(r.route_id) ? { status: 200, headers: {}, body } : null);
    await execute(note("Pin Django==5.2.8"));
    expect((await checked()).receipts).toEqual([{ text: "OSV couldn't be asked about Django 5.2.8.", level: "unknown" }]);
  }
});
