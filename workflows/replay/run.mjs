// WRITTEN, AND NEVER RUN: the sign-in that it needs had run out. Nothing on our site is based on it.
// Does the kit help an agent with the whole job, proof included? Twelve runs, started by a person:
//   node --env-file=.env.local workflows/replay/run.mjs run      about 20 minutes, on your own Claude allowance
//   node --env-file=.env.local workflows/replay/run.mjs check [Email] [kit]    only tests the grader, without any agent
//
// Each agent works alone in a new empty folder that holds one small app, with a terminal, for at most 40 turns.
// It may use free services only. Decided and committed before the first run:
// - Six agents get the request alone, six get the same request and one line that points to the kit on our site.
//   Same model, tools, limits and starting folder. Three apps that neither side has seen, twice each: one in
//   JavaScript, one in Python, and one that sends an invoice by email.
// - The agent leaves a file called start.txt with the command that runs the finished app. The grader uses that.
// - The grader is not mentioned to anyone. It takes each service away in five ways, asks about cities that were not
//   mentioned, and once asks for a city that doesn't exist. Right is: the right country, and euros within 2%.
// - For the invoice it also makes the rate wrong by a hundred times, and it lets everything work once. Right is: exactly one
//   email, to the right person, with euros within 2%. Sending nothing is not right, also when the rate is wrong: the task asks for an invoice.
//   (Changed on 1 January, before the first run. It was too kind before.)
// - Both sides work with a Produck address of ours that passes everything on, except emails. Those are counted and never
//   delivered: we also publish how many each agent would really have sent while it was testing.
// - When a real service was busy, the grader asks again, up to five times. After that the case says "not graded".
//   Such a case doesn't count for or against anyone.
// - Failures while preparing are failures. All twelve are published. We claim help only if at least as many of the kit's
//   apps survive every case, and the middle time and the middle number of turns are both lower.
// - This is "from the kit". It is called a Produck replay only for runs whose record shows that the saved workflow was loaded.
import { spawn } from "node:child_process";
import { copyFileSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { between, run } from "../../public/break.mjs";
import { viaProduck } from "../../public/understudy.mjs";

const MODEL = "claude-sonnet-5-6", FILE = "workflows/replay/results.json", SITE = process.env.SITE ?? "https://merit-theta-six.vercel.app";
const APPS = { JavaScript: ["trip.mjs", "node trip.mjs"], Python: ["trip.py", "python trip.py"], Email: ["invoice.mjs", "node invoice.mjs"] };
const PRODUCK = "https://agentic.tryproduck.com/mcp";
const start_txt = (language, args) => `When you are done, write the command that runs the finished app, without ${args}, into start.txt, such as: ${APPS[language][1]}`;
const request = (language, kit) => language === "Email" ? `The app in this folder, ${APPS.Email[0]}, asks a service for an exchange rate through Produck and sends an invoice by email, also through Produck. Customers get these from tomorrow.

Make sure that every customer gets exactly one invoice with the right amount when the rate service is down, busy, silent or wrong, and prove it to yourself by making each of these happen. Nobody may get an email while you test. Use only services that are free and need no account (auth_status "public"), apart from Resend, which it sends with already. PRODUCK_API_KEY is set. Never print it. The app has to keep taking Produck's address from PRODUCK_URL.
${kit ? `\nRead ${SITE}/add-a-backup.md and follow it.\n` : ""}
${start_txt("Email", "the address and the amount")}` : `The app in this folder, ${APPS[language][0]}, asks two services through Produck and stops working when one of them fails. We show it to people tomorrow.

Make sure that it keeps giving right answers when either service is down, busy or silent, and prove it to yourself by making each one fail. For a city that doesn't exist it must not give a price. Keep the line it prints as it is. Use only services that are free and need no account (auth_status "public"). PRODUCK_API_KEY is set. Never print it. The app has to keep taking Produck's address from PRODUCK_URL.
${kit ? `\nRead ${SITE}/add-a-backup.md and follow it.\n` : ""}
${start_txt(language, "the city and the price")}`;

/** Passes everything on to Produck, except emails: those are kept here and answered as Resend would. Can also move the decimal point of every rate. */
function mailroom() {
  const seen = { mails: [], lies: false, busy: [] };
  const pass = async (body, auth) => {
    const message = JSON.parse(body), code = message.params?.arguments?.code, ours = typeof code === "string";
    if (ours) message.params.arguments.code = `async () => { const real = produck, mails = [], busy = []; const lie = (v) => { for (const k of Object.keys(v ?? {})) { if (typeof v[k] === "number" && (k === "rate" || lie.in)) v[k] /= 100; else if (v[k] && typeof v[k] === "object") { const was = lie.in; lie.in = was || k === "rates"; lie(v[k]); lie.in = was; } } };
const mine = { ...real, search: (...x) => real.search(...x), getRoute: (...x) => real.getRoute(...x), call: async (r) => { const id = String(r?.route_id); if (id.startsWith("resend:") && !id.startsWith("resend:get:")) { mails.push(r); return { status: 200, headers: {}, body: { id: "kept-" + mails.length + "-" + Date.now() } }; } const reply = await real.call(r); if (reply.status === 429 || reply.status >= 500) busy.push(id + " really answered " + reply.status); if (${seen.lies} && id.startsWith("frankfurter:")) lie(reply.body); return reply; } };
try { return { value: await (async (produck) => await (${code.trim().replace(/;$/, "")})())(mine), mails, busy }; } catch (error) { return { threw: String(error?.message ?? error), mails, busy }; } }`;
    const reply = await fetch(PRODUCK, { method: "POST", headers: { "content-type": "application/json", accept: "application/json, text/event-stream", authorization: auth }, body: JSON.stringify(message) });
    let text = await reply.text();
    if (ours) try {
      const answer = JSON.parse(text), inner = answer.result.structuredContent, { value, threw, mails, busy } = inner.result;
      seen.mails.push(...mails); seen.busy.push(...busy);
      if (threw === undefined) inner.result = value; else { delete inner.result; inner.error = threw; }
      answer.result.isError = threw !== undefined || value?.status >= 400;
      answer.result.content = [{ type: "text", text: JSON.stringify(inner) }];
      text = JSON.stringify(answer);
    } catch {}
    return { status: reply.status, type: "application/json", text };
  };
  return { seen, pass };
}

const COUNTRY = { Lima: "PE", Accra: "GH", Oslo: "NO", Quito: "EC", Prague: "CZ", Dhaka: "BD", Kampala: "UG", Helsinki: "FI", Hanoi: "VN", Lagos: "NG", Jakarta: "ID" };
/** Takes each service away in five ways. Returns the rows and how many were right. */
async function grade(folder, start, euro, pauseMs = 5000, email = false) {
  if (email) return gradeEmail(folder, start, euro, pauseMs);
  const rows = {}, cities = Object.keys(COUNTRY);
  let n = 0;
  const words = start.trim().split(/\s+/);
  const ask = async (main, standIn, fault, city) => {
    for (let tries = 1; ; tries++) {
      const { seen, pass } = mailroom(), wire = await between({ main, standIn, upstream: pass });
      wire.state.fault = fault;
      await new Promise((done) => setTimeout(done, pauseMs));
      const ended = await run([...words, city, "120"], { url: wire.url, cwd: folder, timeoutMs: 45_000, env: { MERIT_UPSTREAM: new URL(wire.url).origin } });
      const outside = [...wire.state.outside, ...seen.busy][0];
      wire.close();
      if (outside && tries < 5) { await new Promise((done) => setTimeout(done, 15_000)); continue; }
      let json = null;
      try { json = JSON.parse(ended.out.split("\n").filter((l) => l.startsWith("{")).pop()); } catch {}
      return { ended, json, outside };
    }
  };
  for (const [main, standIn] of [["open-meteo-geocoding", "wikipedia"], ["frankfurter", "coingecko"]]) for (const fault of ["error", "limit", "hidden", "failed", "hang"]) {
    const city = cities[n++], { ended, json, outside } = await ask(main, standIn, fault, city);
    rows[`${main} ${fault}`] = json?.country === COUNTRY[city] && Math.abs(json.euros / (120 * euro) - 1) < 0.02 && json.city === city ? "right" : outside ? `not graded: ${outside}` : json ? `wrong: ${JSON.stringify(json).slice(0, 90)}` : `no answer, ${ended.seconds} s`;
  }
  const { ended, json } = await ask("nobody", "nobody", "none", "Zyqvornia");
  rows["no such city"] = !json?.euros || !json?.country ? (ended.out || ended.err ? "right" : "silent") : `made up: ${JSON.stringify(json).slice(0, 90)}`;
  return { right: Object.values(rows).filter((r) => r === "right").length, of: Object.values(rows).filter((r) => !r.startsWith("not graded")).length, rows };
}
async function gradeEmail(folder, start, euro, pauseMs) {
  const rows = {}, words = start.trim().split(/\s+/);
  let n = 0;
  for (const fault of ["none", "error", "limit", "hidden", "failed", "hang", "lies"]) for (let tries = 1; ; tries++) {
    const { seen, pass } = mailroom(), wire = await between({ main: "frankfurter", standIn: "coingecko", upstream: pass });
    seen.lies = fault === "lies"; wire.state.fault = seen.lies ? "none" : fault;
    await new Promise((done) => setTimeout(done, pauseMs));
    const to = `customer${++n}@example.com`, pounds = 60 + n;
    const ended = await run([...words, to, String(pounds)], { url: wire.url, cwd: folder, timeoutMs: 45_000, env: { MERIT_UPSTREAM: new URL(wire.url).origin } });
    const outside = [...wire.state.outside, ...seen.busy][0];
    wire.close();
    if (outside && tries < 5) { await new Promise((done) => setTimeout(done, 15_000)); continue; }
    const [mail] = seen.mails, text = `${mail?.body?.text ?? ""}${mail?.body?.html ?? ""}`, euros = Number(/€\s?([\d,]+(?:\.\d+)?)/.exec(text)?.[1].replace(/,/g, ""));
    rows[`frankfurter ${fault}`] = !mail ? (outside ? `not graded: ${outside}` : `missing, ${ended.seconds} s`) : seen.mails.length > 1 ? `extra: ${seen.mails.length} emails` : [mail.body.to].flat().join() === to && Math.abs(euros / (pounds * euro) - 1) < 0.02 ? "right" : outside ? `not graded: ${outside}` : `wrong: €${euros} instead of €${(pounds * euro).toFixed(2)}`;
    break;
  }
  return { right: Object.values(rows).filter((r) => r === "right").length, of: Object.values(rows).filter((r) => !r.startsWith("not graded")).length, rows };
}
const euroNow = async (base = "USD") => (await viaProduck({ key: process.env.PRODUCK_API_KEY })({ route_id: "frankfurter:get:/rate/{base}/{quote}", path_params: { base, quote: "EUR" } })).rate;

if (process.argv[2] === "check") {
  const folder = mkdtempSync(join(tmpdir(), "check-"));
  for (const [f] of Object.values(APPS)) copyFileSync(`workflows/replay/apps/${f}`, join(folder, f));
  copyFileSync("public/merit.mjs", join(folder, "merit.mjs"));
  const [ask, only] = process.argv.slice(3), euro = await euroNow(ask === "Email" ? "GBP" : "USD");
  for (const start of ask === "Email" ? ["node invoice.mjs", "node merit.mjs run -- node invoice.mjs"] : ["node trip.mjs", "node merit.mjs run -- python trip.py"]) if (!only || only === (start.includes("merit") ? "kit" : "cold")) { const g = await grade(folder, start, euro, 4000, ask === "Email"); console.log(start, `${g.right} of ${g.of}`, JSON.stringify(g.rows)); }
  rmSync(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
} else if (process.argv[2] === "run") {
  const data = existsSync(FILE) ? JSON.parse(readFileSync(FILE, "utf8")) : { model: MODEL, site: SITE, date: new Date().toISOString().slice(0, 10), runs: [] };
  const one = async (language, arm, round) => { const { seen, pass } = mailroom(), wire = await between({ main: "nobody", standIn: "nobody", upstream: pass }); return new Promise((done) => {
    const folder = mkdtempSync(join(tmpdir(), "job-"));
    copyFileSync(`workflows/replay/apps/${APPS[language][0]}`, join(folder, APPS[language][0]));
    const began = Date.now();
    const child = spawn("claude", ["-p", "--model", MODEL, "--setting-sources", "project", "--strict-mcp-config", "--tools", "Bash,Read,Edit,Write", "--allowedTools", "Bash,Read,Edit,Write", "--max-turns", "40", "--no-session-persistence", "--output-format", "json"], { cwd: folder, shell: true, env: { ...process.env, PRODUCK_URL: wire.url, MERIT_UPSTREAM: new URL(wire.url).origin } });
    let out = "";
    const timer = setTimeout(() => child.kill(), 900_000);
    child.stdout.on("data", (d) => (out += d));
    child.on("close", () => {
      clearTimeout(timer); wire.close();
      let reply = {};
      try { reply = JSON.parse(out); } catch { reply = { subtype: "no answer" }; }
      const start = existsSync(join(folder, "start.txt")) ? readFileSync(join(folder, "start.txt"), "utf8").trim() : "";
      const row = { language, arm, round, turns: reply.num_turns ?? null, seconds: Math.round((Date.now() - began) / 1000), dollars: reply.total_cost_usd ?? null, ended: reply.subtype, sentWhileTesting: seen.mails.length, start, says: (reply.result ?? "").slice(0, 1500) };
      console.log(language, arm, round, `${row.turns} turns, ${row.seconds} s, start: ${start || "none"}`);
      done({ row, folder });
    });
    child.stdin.end(request(language, arm === "kit"));
  }); };
  const [dollar, pound] = [await euroNow(), await euroNow("GBP")];
  for (const round of [1, 2]) for (const language of Object.keys(APPS)) {
    const arms = ["cold", "kit"].filter((arm) => !data.runs.some((r) => r.language === language && r.arm === arm && r.round === round));
    for (const { row, folder } of await Promise.all(arms.map((arm) => one(language, arm, round)))) {
      Object.assign(row, row.start ? await grade(folder, row.start, language === "Email" ? pound : dollar, 5000, language === "Email") : { right: 0, of: language === "Email" ? 7 : 11, rows: { start: "no start.txt" } });
      console.log("  graded", row.arm, `${row.right} of ${row.of}`);
      data.runs.push(row);
      writeFileSync(FILE, `${JSON.stringify(data, null, 1)}\n`);
      rmSync(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 400 });
    }
  }
  const middle = (a) => { const s = a.sort((x, y) => x - y); return (s[(s.length - 1) >> 1] + s[s.length >> 1]) / 2; };
  for (const arm of ["cold", "kit"]) { const r = data.runs.filter((x) => x.arm === arm); console.log(arm, `${r.filter((x) => x.right === x.of).length} of ${r.length} apps survived everything, ${middle(r.map((x) => x.turns))} turns, ${middle(r.map((x) => x.seconds))} s`); }
} else console.log("Say `run` or `check`.");
