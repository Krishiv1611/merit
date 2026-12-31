import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { mayLeave, rehearsal, rehearseCheck, rehearseLive, sameDraft } from "../public/merit.mjs";
import { fakeRouter } from "./fake-router";

let router: Awaited<ReturnType<typeof fakeRouter>>, folder = "", said = "", stage: any = null;
beforeEach(async () => { router = await fakeRouter(); folder = mkdtempSync(join(tmpdir(), "re hearse ")); said = ""; vi.spyOn(console, "log").mockImplementation((line) => void (said += `${line}\n`)); });
afterEach(() => { vi.restoreAllMocks(); stage?.wire.close(); stage = null; router.close(); rmSync(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); });

const run = async (program: string, options = {}) => {
  stage = await rehearsal({ upstream: router.url, timeoutMs: 300, ...options });
  writeFileSync(join(folder, "app.mjs"), program);
  const child = spawn("node", ["app.mjs"], { cwd: folder, env: stage.env });
  let out = "", err = "";
  child.stdout.on("data", (d) => (out += d)); child.stderr.on("data", (d) => (err += d));
  const code = await new Promise((done) => child.on("close", done));
  return { out: out.trim(), err, code, seen: stage.seen };
};
const MAIL = '{ from: "a@x.test", to: ["b@x.test"], subject: "Hello", text: "Hi, it costs 5." }';
const through = (request: string, path = "/mcp") => `const r = await fetch("https://agentic.tryproduck.com${path}", { method: "POST", body: JSON.stringify(${path === "/mcp" ? '{ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "execute", arguments: { code } } }' : "{ code }"}) }).then((x) => x.json()); const { result } = r.result?.structuredContent ?? r; console.log(result.status, JSON.stringify(result.body));`.replace(/^/, `const code = ${request};\n`);
/** Nothing that sends may ever have reached Produck. */
const nothingLeft = () => expect(router.seen.calls.filter((c) => /:post:/.test(c.route_id))).toEqual([]);

it.each([
  ["through Produck, over MCP", through(`\`async () => produck.call({ route_id: "resend:post:/emails", body: ${MAIL} })\``)],
  ["through Produck, over REST", through(`\`async () => produck.call({ route_id: "resend:post:/emails", body: ${MAIL} })\``, "/api/v1/execute")],
  ["through a route that is put together while it runs", through(`\`async () => { const p = produck; const id = ["resend", "post", "/emails"].join(":"); return p.call({ route_id: id, body: ${MAIL} }); }\``)],
  ["straight to Resend", `const r = await fetch("https://api.resend.com/emails", { method: "POST", headers: { authorization: "Bearer x" }, body: JSON.stringify(${MAIL}) }); console.log(r.status, await r.text());`],
  ["straight to Resend, with a Request", `const r = await fetch(new Request("https://api.resend.com/emails", { method: "POST", body: JSON.stringify(${MAIL}) })); console.log(r.status, await r.text());`],
  ["from a child process", `import { execFileSync } from "node:child_process"; console.log(execFileSync(process.execPath, ["--input-type=module", "-e", ${JSON.stringify(`const r = await fetch("https://api.resend.com/emails", { method: "POST", body: JSON.stringify(${MAIL}) }); console.log(r.status, await r.text());`)}], { encoding: "utf8" }));`],
])("catches an email that is sent %s", async (_, program) => {
  const { out, seen } = await run(program);
  expect(out).toMatch(/^200 \{"id":"rehearsal-1"\}$/);
  expect(seen.emails).toEqual([{ to: ["b@x.test"], subject: "Hello", text: "Hi, it costs 5.", by: expect.stringContaining("Resend") }]);
  nothingLeft();
}, 30_000);
it.each([
  ["another address", 'await fetch("https://hooks.slack.test/services/1", { method: "POST", body: "{}" });', "POST https://hooks.slack.test/services/1"],
  ["node:https, imported by name", 'import { request } from "node:https"; request("https://api.sendgrid.test/v3/mail/send", { method: "POST" }).end("{}");', "POST https://api.sendgrid.test/v3/mail/send"],
  ["node:https, with options only", 'import https from "node:https"; https.request({ hostname: "api.telegram.test", path: "/botX/sendMessage", method: "POST" }).end("{}");', "POST https://api.telegram.test/botX/sendMessage"],
  ["require", 'import { createRequire } from "node:module"; createRequire(import.meta.url)("https").request({ host: "api.twilio.test", path: "/m", method: "PUT" }).end();', "PUT https://api.twilio.test/m"],
  ["a mail server", 'import { connect } from "node:net"; await new Promise((_, no) => connect(587, "smtp.test").on("error", no));', "SMTP smtp://smtp.test:587"],
  ["a mail server over TLS", 'import { connect } from "node:tls"; await new Promise((_, no) => connect({ port: 465, host: "smtp.test" }).on("error", no));', "SMTP smtp://smtp.test:465"],
  ["a library with its own connections", 'import tls from "node:tls"; await new Promise((_, no) => tls.connect({ port: 443, host: "api.sendgrid.test" }).on("error", no));', "CONNECT tls://api.sendgrid.test:443"],
  ["http2", 'import http2 from "node:http2"; await new Promise((_, no) => http2.connect("https://api.push.test").on("error", no));', "CONNECT tls://api.push.test:443"],
])("holds what goes out by %s, and says so", async (_, program, held) => {
  const { code, err, seen } = await run(program);
  expect(code).not.toBe(0);
  expect(err).toContain("Merit held");
  expect(seen.held).toEqual([held]);
}, 30_000);
it("still lets a program read from the internet and from this computer", async () => {
  const { out, seen } = await run(`const a = await fetch("https://agentic.tryproduck.com/api/v1/execute", { method: "POST", body: JSON.stringify({ code: 'async () => produck.call({ route_id: "frankfurter:get:/rate/{base}/{quote}", path_params: { base: "USD", quote: "INR" } })' }) }).then((r) => r.json()); const b = await fetch(process.env.MERIT_LOCAL + "/nothing").then((r) => r.status); const c = await fetch("https://nowhere.invalid/").catch((e) => e.cause?.code ?? e.message); console.log(a.result.body.rate, b, c);`);
  expect(out).toMatch(/^93\.56 \d+ (ENOTFOUND|EAI_AGAIN)$/);
  expect(seen.held).toEqual([]);
}, 30_000);
it("brings a Produck call to us that takes the older way out", async () => {
  const { out, seen } = await run(`import https from "node:https"; const code = 'async () => produck.call({ route_id: "resend:post:/emails", body: ${MAIL} })'; const q = https.request("https://agentic.tryproduck.com/mcp", { method: "POST", headers: { "content-type": "application/json" } }, (a) => { let t = ""; a.on("data", (d) => (t += d)); a.on("end", () => console.log(JSON.parse(t).result.structuredContent.result.body.id)); }); q.end(JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "execute", arguments: { code } } }));`);
  expect([out, seen.emails.length]).toEqual(["rehearsal-1", 1]);
  nothingLeft();
}, 30_000);
it("holds a send that it doesn't know, answers like Resend, and counts every email", async () => {
  const { out, seen } = await run(through(`\`async () => { const a = await produck.call({ route_id: "discord:post:/channels/{id}/messages", body: { content: "hi" } }); const b = await produck.call({ route_id: "resend:post:/emails", body: { to: "x@x.test" } }); const c = await produck.call({ route_id: "resend:post:/emails", body: ${MAIL} }); const d = await produck.call({ route_id: "resend:post:/emails", body: ${MAIL} }); return { status: b.status, body: [a.body.ok, b.body.message, c.body.id !== d.body.id] }; }\``));
  expect(out).toBe('422 [true,"Missing `from` field.",true]');
  expect([seen.emails.length, seen.held]).toEqual([2, ["discord:post:/channels/{id}/messages"]]);
  nothingLeft();
}, 30_000);
it("knows what may leave", () => {
  const rows: [string, string, string][] = [["GET", "https://api.anywhere.test/x", "pass"], ["POST", "https://api.openai.com/v1/chat/completions", "pass"], ["POST", "http://localhost:3000/api", "pass"], ["POST", "http://127.0.0.1:5000/", "pass"], ["POST", "https://api.resend.com/emails", "email"], ["POST", "https://api.resend.com/emails/batch", "held"], ["DELETE", "https://api.resend.com/emails/1", "held"], ["POST", "https://localhost.evil.test/", "held"], ["POST", "https://api.openai.com.evil.test/", "held"], ["POST", "https://agentic.tryproduck.com/mcp", "produck"]];
  for (const [method, url, verdict] of rows) expect([url, mayLeave(method, url)]).toEqual([url, verdict]);
  expect(mayLeave("POST", "https://db.mine.test/query", ["mine.test"])).toBe("pass");
  expect(mayLeave("POST", "https://notmine.test/query", ["mine.test"])).toBe("held");
});
it("takes no orders from another page", async () => {
  stage = await rehearsal({ upstream: router.url });
  for (const headers of [{ origin: "https://evil.test" }, { "sec-fetch-site": "cross-site" }]) expect((await fetch(`${stage.wire.url}/__merit/held`, { method: "POST", headers: headers as any, body: '{"email":true,"body":"{}"}' })).status).toBe(403);
  expect(stage.seen.emails).toEqual([]);
});

const mail = (text: string, more = {}) => [{ to: ["a@x.test"], subject: "Booking 7315", text, ...more }];
it.each([
  ["the same", mail("It costs ₹4,584.44."), "same"],
  ["changed by exactly the rate", mail("It costs ₹4,587.38."), "same"],
  ["a decimal point off", mail("It costs ₹45.84."), "wrong"],
  ["changed by another amount", mail("It costs ₹4,599.00."), "wrong"],
  ["another booking number", mail("It costs ₹4,584.44.", { subject: "Booking 7316" }), "wrong"],
  ["somebody else", mail("It costs ₹4,584.44.", { to: ["b@x.test"] }), "wrong"],
  ["other words", mail("It costs NaN."), "wrong"],
  ["two emails", [...mail("It costs ₹4,584.44."), ...mail("It costs ₹4,584.44.")], "extra"],
  ["none", [], "missing"],
])("compares drafts strictly: %s", (_, now, result) => {
  expect(sameDraft(mail("It costs ₹4,584.44."), now, [93.62 / 93.56]).result).toBe(result);
});

const check = (program: string, options = {}) => { writeFileSync(join(folder, "app.mjs"), program); return rehearseCheck(["node", "app.mjs"], { cwd: folder, upstream: router.url, timeoutMs: 300, longestMs: 8000, ...options }); };
const TICKET = readFileSync("public/kit/ticket.mjs", "utf8");
it("shows the wrong email that an app would have sent, and the right one with a second opinion", async () => {
  expect(await check(TICKET)).toBe(0);
  expect(said).toMatch(/Frankfurter says 200, with a wrong number\n {2}as it is {4}SENDS A WRONG ONE {2}“your ticket costs ₹45\.84\. Please pay by Friday\.”\n {2}with Merit {2}THE SAME {2}CoinGecko stood in\. “your ticket costs ₹4,587\.38/);
  expect(said).toMatch(/Frankfurter is down\n {2}as it is {4}SENDS NOTHING/);
  expect(said).toContain("As it is, 1 of 2 would have sent something wrong. With Merit, 2 of 2 sent the right email.");
  nothingLeft();
}, 60_000);
it("fails an app that writes to people twice when something goes wrong", async () => {
  expect(await check(TICKET.replace("const { id } =", 'if (rate !== 93.56) await produck({ route_id: "resend:post:/emails", body: { from: "a@x.test", to: [to], subject: "Sorry", text: "Try later" } });\nconst { id } ='))).toBe(1);
  expect(said).toContain("TOO MANY");
}, 60_000);
const OWN = (sane: string) => TICKET.replace("const { rate } = await", `const second = async () => { const { bitcoin: b } = await produck({ route_id: "coingecko:get:/simple/price", query: { ids: "bitcoin", vs_currencies: "usd,inr" } }); return { rate: b.inr / b.usd }; };
const { rate } = await`).replace(/path_params: \{ base: "USD", quote: "INR" \} \}\)/, (all) => `${all}.then((x) => ${sane}, second)`);
it("sees that an app looks after itself, with a stand-in of its own", async () => {
  expect(await check(OWN("(x.rate > 30 ? x : second())"))).toBe(0);
  expect(said.match(/as it is {4}THE SAME {2}“your ticket costs ₹4,587\.38/g)).toHaveLength(2);
  expect(said).toContain("As it is, 0 of 2 would have sent something wrong.");
}, 60_000);
it("isn't fooled by an app that has a stand-in and doesn't use it when the rate is wrong", async () => {
  await check(OWN("(second(), x)"));
  expect(said).toMatch(/wrong number\n {2}as it is {4}SENDS A WRONG ONE {2}“your ticket costs ₹45\.84/);
}, 60_000);
it("proves nothing with an app that sends nothing", async () => {
  expect(await check('console.log("hello");')).toBe(2);
  expect(said).toContain("no email that I can read");
}, 30_000);
const page = async (program: string) => {
  writeFileSync(join(folder, "app.mjs"), program);
  const live = await rehearseLive(["node", "app.mjs"], { cwd: folder, upstream: router.url, timeoutMs: 300 });
  stage = { wire: { close: live.close } };
  const get = () => fetch(`${live.url}/__merit/state`).then((r) => r.json());
  const until = async (ok: (s: any) => boolean) => { for (let i = 0; i < 100; i++) { const s = await get(); if (!s.busy && ok(s)) return s; await new Promise((r) => setTimeout(r, 60)); } throw new Error(JSON.stringify(await get())); };
  const order = (what: unknown, headers: Record<string, string> = { origin: live.url }) => fetch(`${live.url}/__merit/set`, { method: "POST", headers, body: JSON.stringify(what) });
  return { live, until, order };
};
it("runs a program again at each switch, and says whether you'd send that email", async () => {
  const { live, until, order } = await page(TICKET);
  expect(await until((s) => s.healthy)).toMatchObject({ calm: true, watching: true, services: [{ id: "frankfurter", canLie: true, covered: true, mode: "works" }], healthy: { to: ["asha@example.com"] } });
  await order({ service: "frankfurter", mode: "lies" });
  expect(await until((s) => s.result)).toMatchObject({ result: "wrong", verdict: "Would you send this email? 45.84 instead of 4,584.44.", condition: "Frankfurter lies, as your app is", now: { text: expect.stringContaining("₹45.84") } });
  await order({ merit: true });
  expect(await until((s) => s.result)).toMatchObject({ result: "same", condition: "Frankfurter lies, with Merit", now: { text: expect.stringContaining("₹4,587.38") }, log: [expect.stringContaining("can't be right. CoinGecko stood in")] });
  // Only its own page may give orders, and nothing but the known switches.
  expect((await order({ merit: false }, { origin: "https://evil.test" })).status).toBe(403);
  expect((await order({ merit: false }, {})).status).toBe(403);
  await order({ service: "frankfurter", mode: "explodes" });
  expect(await until((s) => s.result)).toMatchObject({ merit: true, services: [{ mode: "lies" }] });
  const html = await fetch(live.url);
  expect(html.headers.get("content-security-policy")).toContain("default-src 'none'");
  expect(await html.text()).not.toMatch(/innerHTML|https?:\/\//);
  nothingLeft();
}, 60_000);
it("switches a service under a web app that keeps running", async () => {
  const web = TICKET.replace(/const \{ rate \}[\s\S]*$/, `import { createServer } from "node:http";
const server = createServer(async (q, a) => { try { const { rate } = await produck({ route_id: "frankfurter:get:/rate/{base}/{quote}", path_params: { base: "USD", quote: "INR" } }); await produck({ route_id: "resend:post:/emails", body: { from: "a@x.test", to, subject: "Ticket", html: "<p>It costs <b>" + (rate * DOLLARS).toFixed(2) + "</b></p>" } }); a.end("ok"); } catch { a.writeHead(500); a.end("no"); } });
server.listen(0, () => console.log("Ready on http://localhost:" + server.address().port));`);
  const { until, order } = await page(web);
  const { address } = await until((s) => s.address);
  await fetch(address);
  expect(await until((s) => s.healthy)).toMatchObject({ finished: false, healthy: { text: "It costs 4584.44" } });
  await order({ service: "frankfurter", mode: "lies" });
  expect(await until((s) => !s.calm)).toMatchObject({ verdict: "Now use your app again.", now: null });
  await fetch(address);
  expect(await until((s) => s.now)).toMatchObject({ result: "wrong", now: { text: "It costs 45.84" } });
  await order({ merit: true });
  await fetch(address);
  expect(await until((s) => s.now)).toMatchObject({ result: "same", now: { text: "It costs 4587.38" } });
  nothingLeft();
}, 60_000);
