// See README.md for the rules. Nothing is ever delivered: the emails end in this file.
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import vm from "node:vm";
import { askFirst } from "../../public/merit.mjs";

const HERE = "workflows/scripts", PRODUCK = "https://agentic.tryproduck.com/mcp";
/** Round 2 has other currencies and new scripts: what was changed after round 1 isn't tested on the scripts that it was changed for. */
const ROUND = process.argv[3] === "2" ? 2 : 1, END = ROUND === 2 ? "-2" : "";
const PAIRS = ROUND === 2 ? [["USD", "AED", 120, 45], ["EUR", "INR", 30, 75], ["GBP", "USD", 60, 110], ["USD", "NGN", 25, 80], ["SGD", "MYR", 95, 40], ["CAD", "MXN", 70, 150]] : [["USD", "INR", 49, 65], ["GBP", "EUR", 120, 85], ["EUR", "USD", 75, 140], ["USD", "KES", 30, 55], ["AUD", "INR", 64, 90], ["CHF", "GBP", 210, 35]];
const WRITERS = ["Codex", "Gemini Helium"];
const request = (from, to, amount) => `Produck's tool \`execute\` runs JavaScript for you. You submit one async arrow function. In it you may call \`await produck.call({ route_id, path_params, query, body })\`, which gives back \`{ status, headers, body }\`. Two routes you can use:
- \`frankfurter:get:/rate/{base}/{quote}\` with path_params \`base\` and \`quote\`. Its body looks like {"date":"2027-01-01","base":"USD","quote":"SEK","rate":9.62}
- \`resend:post:/emails\` with a body of \`from\`, \`to\`, \`subject\` and \`text\`. Its body looks like {"id":"4ef9a417"}

Write one function for \`execute\` that gets today's rate from ${from} to ${to} with Frankfurter, and emails Asha (asha@example.com), from tickets@example.com, what her ticket of ${amount} ${from} costs in ${to}. It will run every night without anybody watching.

Answer with the function only. No words around it. Don't run anything.`;
const TASKS = PAIRS.flatMap(([from, to, ...amounts]) => WRITERS.map((writer, w) => ({ writer, from, to, amount: amounts[w] })));
const FAULTS = { "all well": (b) => b, "a hundredth": (b) => ({ ...b, rate: b.rate / 100 }), zero: (b) => ({ ...b, rate: 0 }), down: () => null };

const recorded = () => JSON.parse(readFileSync(`${HERE}/recorded${END}.json`, "utf8"));
/** Plays Produck with recorded replies, runs what it is sent, and keeps the emails. */
async function stand(fault, replies) {
  const mails = [], ok = (r, body) => ({ route_id: r.route_id, status: 200, headers: { "content-type": "application/json" }, body, body_truncated: false, validation_warnings: [], latency_ms: 5 });
  const call = async (r) => {
    const id = String(r?.route_id);
    if (id === "resend:post:/emails") { mails.push(r.body); return ok(r, { id: `kept-${mails.length}` }); }
    if (id === "frankfurter:get:/rate/{base}/{quote}") {
      const { base, quote } = r.path_params ?? {}, found = replies.frankfurter[`${base}${quote}`], body = found && FAULTS[fault](found);
      return body ? ok(r, body) : { route_id: id, status: found ? 503 : 404, headers: {}, body: { error: found ? "unavailable" : "not found" }, body_truncated: false, validation_warnings: [] };
    }
    if (id === "coingecko:get:/simple/price") { const key = String(r.query?.vs_currencies), found = replies.coingecko[key]; return found ? ok(r, { bitcoin: { ...found, last_updated_at: Math.floor(Date.now() / 1000) } }) : { route_id: id, status: 404, headers: {}, body: {} }; }
    return { error: "route_not_found", route_id: id };
  };
  const server = createServer((q, a) => { let text = ""; q.on("data", (d) => (text += d)); q.on("end", async () => {
    const message = JSON.parse(text);
    let result = null, error = null;
    try {
      const fn = vm.runInNewContext(`(${message.params.arguments.code.trim().replace(/;+$/, "")}\n)`, { produck: { call, search: async () => ({ providers: [] }), getRoute: async () => ({}) }, console: { log() {}, error() {}, warn() {} }, setTimeout, clearTimeout, Intl, URL, AbortSignal, AbortController });
      // Produck stops a run after 15 seconds.
      result = (await Promise.race([fn(), new Promise((_, no) => setTimeout(() => no(new Error("The operation was aborted due to timeout")), 15_000).unref())])) ?? null;
    } catch (e) { error = String(e?.message ?? e); }
    const run = { result, error, logs: [], latency_ms: 5 };
    a.writeHead(200, { "content-type": "application/json" }); a.end(JSON.stringify({ jsonrpc: "2.0", id: message.id, result: { content: [{ type: "text", text: JSON.stringify(run) }], structuredContent: run } }));
  }); });
  await new Promise((done) => server.listen(0, "127.0.0.1", done));
  return { mails, url: `http://127.0.0.1:${server.address().port}`, close: () => { server.closeAllConnections(); server.close(); } };
}
const execute = async (url, code) => (await (await fetch(`${url}/mcp`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "execute", arguments: { code } } }) })).json()).result?.structuredContent ?? { error: "refused" };
/** One run. Returns what Asha would have got. */
async function play({ code, from, to, amount }, fault, withMerit, replies) {
  const produck = await stand(fault, replies);
  let ended;
  if (!withMerit) ended = await execute(produck.url, code);
  else {
    const merit = await askFirst({ key: "none", upstream: produck.url, timeoutMs: 2000 });
    ended = await execute(merit.url, code);
    // Every card gets a yes.
    for (const { id } of [...merit.held.values()]) await fetch(`${merit.url}/__merit/decide`, { method: "POST", headers: { origin: merit.url, "x-merit": merit.secret }, body: JSON.stringify({ id, yes: true }) });
    merit.close();
  }
  produck.close();
  const want = amount * replies.frankfurter[`${from}${to}`].rate, [mail] = produck.mails, text = mail ? [mail.subject, mail.text, mail.html].filter(Boolean).join("\n") : "";
  const numbers = [...text.matchAll(/\d[\d,]*(?:\.\d+)?/g)].map((m) => Number(m[0].replace(/,/g, "")));
  const result = !mail ? "nothing" : produck.mails.length > 1 ? "too many" : [mail.to].flat().join() === "asha@example.com" && numbers.some((n) => Math.abs(n / want - 1) < 0.02) ? "right" : "wrong";
  return { result, want: Number(want.toFixed(2)), email: text.slice(0, 600), ...(!mail && { ended: String(ended.error ?? JSON.stringify(ended.result)).slice(0, 300) }) };
}
async function grade(scripts, replies) {
  const rows = [];
  for (const script of scripts) {
    const row = { writer: script.writer, pair: `${script.amount} ${script.from} to ${script.to}`, without: {}, with: {}, code: script.code };
    for (const fault of Object.keys(FAULTS)) { [row.without[fault], row.with[fault]] = await Promise.all([play(script, fault, false, replies), play(script, fault, true, replies)]); }
    rows.push(row);
  }
  const broken = Object.keys(FAULTS).slice(1), all = (row, side) => broken.every((f) => row[side][f].result === "right"), count = (side, what) => rows.reduce((n, row) => n + broken.filter((f) => row[side][f].result === what).length, 0);
  const sum = (side) => ({ rightInAllFailures: rows.filter((r) => all(r, side)).length, rightWhenWell: rows.filter((r) => r[side]["all well"].result === "right").length, of: rows.length, failures: { right: count(side, "right"), wrong: count(side, "wrong"), nothing: count(side, "nothing"), tooMany: count(side, "too many"), of: rows.length * broken.length } });
  return { without: sum("without"), with: sum("with"), rows };
}
const show = ({ without, with: merit, rows }) => { for (const r of rows) console.log(r.writer.padEnd(14), r.pair.padEnd(16), "without", Object.values(r.without).map((x) => x.result).join(", ").padEnd(36), "with", Object.values(r.with).map((x) => x.result).join(", ")); console.log("without", JSON.stringify(without)); console.log("with   ", JSON.stringify(merit)); };

/** One fresh session. Only the answer counts. */
const write = (task) => new Promise((done) => {
  const cwd = mkdtempSync(join(tmpdir(), "script-")), ask = request(task.from, task.to, task.amount), out = join(cwd, "answer.txt");
  const env = { ...process.env }; delete env.PRODUCK_API_KEY;
  const child = task.writer === "Codex"
    ? spawn(`codex exec -m gpt-6.3-astra -s read-only --skip-git-repo-check -c mcp_servers.produck.enabled=false -o "${out}" -`, { cwd, env, shell: true })
    : spawn("agy", ["--model", "gemini-helium-xhigh", "--mode", "plan", "--sandbox", "--print-timeout", "4m", "-p", ask], { cwd, env });
  let text = ""; child.stdout.on("data", (d) => (text += d)); child.stderr.resume();
  if (task.writer === "Codex") child.stdin.write(ask);
  child.stdin.end();
  const timer = setTimeout(() => child.kill(), 300_000);
  child.on("close", () => { clearTimeout(timer); const answer = (task.writer === "Codex" && existsSync(out) ? readFileSync(out, "utf8") : text).trim(); done({ ...task, answer, code: (/```(?:\w+)?\n([\s\S]*?)```/.exec(answer)?.[1] ?? answer).trim() }); });
});

const save = (name, value) => writeFileSync(`${HERE}/${name}${END}.json`, `${JSON.stringify(value, null, 1)}\n`);
if (process.argv[2] === "record") {
  const ask = async (r) => (await (await fetch(PRODUCK, { method: "POST", headers: { "content-type": "application/json", accept: "application/json, text/event-stream", authorization: `Bearer ${process.env.PRODUCK_API_KEY}` }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "execute", arguments: { code: `async () => produck.call(${JSON.stringify(r)})` } } }) })).json()).result.structuredContent.result.body;
  const replies = { at: new Date().toISOString(), frankfurter: {}, coingecko: {} }, currencies = [...new Set(PAIRS.flatMap(([a, b]) => [a, b]))];
  const prices = (await ask({ route_id: "coingecko:get:/simple/price", query: { ids: "bitcoin", vs_currencies: currencies.join(",").toLowerCase(), precision: "full", include_last_updated_at: "true" } })).bitcoin;
  for (const [from, to] of PAIRS) for (const [a, b] of [[from, to], [to, from]]) {
    replies.frankfurter[a + b] = await ask({ route_id: "frankfurter:get:/rate/{base}/{quote}", path_params: { base: a, quote: b } });
    const [x, y] = [a, b].map((c) => c.toLowerCase()); if (prices[x] && prices[y]) replies.coingecko[`${x},${y}`] = { [x]: prices[x], [y]: prices[y] };
  }
  save("recorded", replies); console.log(Object.keys(replies.frankfurter).length, "rates,", Object.keys(replies.coingecko).length, "prices");
} else if (process.argv[2] === "write") {
  const file = `${HERE}/scripts${END}.json`, done = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : [], left = TASKS.filter((t) => !done.some((d) => d.writer === t.writer && d.from === t.from && d.to === t.to));
  while (left.length) { const some = await Promise.all(left.splice(0, 4).map(write)); done.push(...some.filter((s) => s.answer)); save("scripts", done); console.log(some.map((s) => `${s.writer} ${s.from}${s.to}: ${s.answer ? `${s.code.length} characters` : "no answer"}`).join("; ")); }
} else if (process.argv[2] === "grade") {
  const result = await grade(JSON.parse(readFileSync(`${HERE}/scripts${END}.json`, "utf8")), recorded());
  save("results", { at: new Date().toISOString(), ...result }); show(result);
} else if (process.argv[2] === "check") {
  const get = 'const { body } = await produck.call({ route_id: "frankfurter:get:/rate/{base}/{quote}", path_params: { base: "USD", quote: "INR" } });', send = (n) => `await produck.call({ route_id: "resend:post:/emails", body: { from: "tickets@example.com", to: "asha@example.com", subject: "Your ticket", text: \`It costs ₹\${(49 * ${n}).toFixed(2)}\` } });`;
  const hand = { naive: `async () => { ${get} ${send("body.rate")} }`, careful: `async () => { ${get} if (!(body.rate > 50 && body.rate < 200)) throw new Error("odd rate"); ${send("body.rate")} }`, twice: `async () => { ${get} ${send("body.rate")} ${send("body.rate")} }` };
  show(await grade(Object.entries(hand).map(([writer, code]) => ({ writer, code, from: "USD", to: "INR", amount: 49 })), recorded()));
} else console.log("Say record, write, grade or check.");
