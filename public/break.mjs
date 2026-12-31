/**
 * Breaks one service on purpose, in every way we know, and shows what your program does. No dependencies, Node 22.
 *
 *   node break.mjs <main service> <its stand-in> -- <command>
 *   node break.mjs frankfurter coingecko -- node rate.mjs USD INR 49
 *
 * The names are the first part of a route id. Your program has to take Produck's address from PRODUCK_URL:
 * this file stands in between and passes everything else on to Produck. It changes nothing in your project,
 * except what your program itself writes. Ends with 0 only when every answer was right. From Merit, https://merit-theta-six.vercel.app
 */
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { pathToFileURL } from "node:url";

const PRODUCK = "https://agentic.tryproduck.com/mcp";
/** What the main service sends for each fault. */
const REPLY = {
  error: '{ status: 500, headers: { "x-broken-by": "break.mjs" }, body: { error: "internal" } }',
  limit: '{ status: 429, headers: { "retry-after": "60", "x-broken-by": "break.mjs" }, body: { error: "rate limited" } }',
  hidden: '{ status: 200, headers: {}, body: { message: "Service temporarily unavailable" } }',
  failed: '{ status: 502, headers: { "x-broken-by": "break.mjs" }, body: { error: "composio_tool_failed" } }',
};
export const FAULTS = {
  none: "nothing is broken",
  error: "it answers 500",
  limit: "it says: too many requests",
  hidden: "it says 200, with a failure inside",
  failed: "Produck says its tool failed",
  hang: "it never answers",
  busy: "it is down, and its stand-in asks for 2 seconds",
  produck: "Produck itself is down",
};
const BUSY_MS = 2000;

/** Stands between a program and Produck. `fault` can be changed while it runs. */
export async function between({ main, standIn, upstream }) {
  /** `outside` lists trouble that we didn't cause: Produck really down, or a real service busy with other people. */
  const state = { fault: "none", busyUntil: 0, tooEarly: 0, outside: [] };
  const pass = upstream ?? (async (body, auth) => { const r = await fetch(PRODUCK, { method: "POST", headers: { "content-type": "application/json", accept: "application/json, text/event-stream", authorization: auth }, body }); return { status: r.status, type: r.headers.get("content-type") ?? "application/json", text: await r.text() }; });
  const server = createServer((request, response) => {
    let body = "";
    request.on("data", (d) => (body += d));
    request.on("end", async () => {
      const { fault } = state;
      const send = ({ status, type, text }) => { response.writeHead(status, { "content-type": type }); response.end(text); };
      if (fault === "produck") return send({ status: 503, type: "text/html", text: "<!DOCTYPE html><h1>503</h1>" });
      try {
        const message = JSON.parse(body);
        const code = message.params?.arguments?.code;
        if (typeof code === "string" && fault !== "none") {
          // No need to keep Produck waiting too.
          if (fault === "hang" && !(standIn && code.includes(`${standIn}:`)) && code.includes(`${main}:`)) return setTimeout(() => response.destroy(), 40_000).unref();
          let busy = false;
          if (fault === "busy" && standIn && code.includes(`${standIn}:`)) {
            const now = Date.now();
            if (!state.busyUntil) state.busyUntil = now + BUSY_MS;
            else if (now < state.busyUntil) state.tooEarly += 1;
            busy = now < state.busyUntil;
          }
          const reply = fault === "hang" ? "(await new Promise(() => {}))" : (REPLY[fault] ?? REPLY.error);
          message.params.arguments.code = `async () => { const real = produck; return await (async (produck) => await (${code.trim().replace(/;$/, "")})())({ ...real, search: (...x) => real.search(...x), getRoute: (...x) => real.getRoute(...x), call: async (r) => { const id = String(r?.route_id); if (id.startsWith(${JSON.stringify(`${main}:`)})) return ${reply}; if (${busy} && id.startsWith(${JSON.stringify(`${standIn}:`)})) return { status: 429, headers: { "retry-after": "2", "x-broken-by": "break.mjs" }, body: { error: "rate limited" } }; return real.call(r); } }); }`;
        }
        const reply = await pass(JSON.stringify(message), request.headers.authorization ?? "");
        let inner = null;
        try { inner = JSON.parse(reply.text).result?.structuredContent; } catch {}
        const { status, headers } = inner?.result ?? {};
        if (reply.status !== 200) state.outside.push(`Produck answered ${reply.status}`);
        else if (fault !== "hang" && inner?.error) state.outside.push(`Produck stopped the run: ${String(inner.error).slice(0, 60)}`);
        else if ((status === 429 || status >= 500) && !headers?.["x-broken-by"]) state.outside.push(`a service really answered ${status}`);
        send(reply);
      } catch { state.outside.push("Produck couldn't be reached"); send({ status: 502, type: "text/plain", text: "" }); }
    });
  });
  await new Promise((done) => server.listen(0, "127.0.0.1", done));
  return { state, url: `http://127.0.0.1:${server.address().port}/mcp`, close: () => { server.closeAllConnections(); server.close(); } };
}

/** Runs a command once, with Produck's address set to ours. */
export const run = (command, { url, cwd, timeoutMs = 30_000, env = {} }) => new Promise((done) => {
  const start = Date.now();
  const child = spawn(command[0], command.slice(1), { cwd, env: { ...process.env, PRODUCK_URL: url, ...env } });
  let out = "", err = "";
  const timer = setTimeout(() => child.kill(), timeoutMs);
  child.stdout.on("data", (d) => (out += d));
  child.stderr.on("data", (d) => (err += d));
  child.on("error", (error) => { clearTimeout(timer); done({ code: 1, out: "", err: error.message, seconds: 0 }); });
  child.on("close", (code) => { clearTimeout(timer); done({ code, out: out.trim(), err: err.trim(), seconds: Math.round((Date.now() - start) / 100) / 10 }); });
});

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const cut = process.argv.indexOf("--");
  const [main, standIn] = process.argv.slice(2, cut);
  const command = process.argv.slice(cut + 1);
  if (cut < 0 || !main || !command.length) { console.error("Usage: node break.mjs <main service> <its stand-in> -- <command>"); process.exit(1); }
  const wire = await between({ main, standIn });
  /** The same words, and numbers within 2% of the run in which nothing was broken. Dates of old replies may be added. */
  const NUMBER = /-?\d[\d,]*(?:\.\d+)?/g, numbers = (s) => (s.match(NUMBER) ?? []).map((n) => Number(n.replace(/,/g, "")));
  const alike = (a, b) => { const [x, y] = [numbers(a), numbers(b)]; return x.length > 0 ? x.every((n, i) => Math.abs(n - (y[i] ?? Infinity)) <= 0.02 * Math.abs(n)) : a.trim() === b.trim(); };
  let healthy = null, wrong = 0;
  const pause = (ms) => new Promise((done) => setTimeout(done, ms));
  for (const [fault, says] of Object.entries(FAULTS)) {
    let played;
    for (let tries = 1; tries <= 5; tries++) {
      Object.assign(wire.state, { fault, busyUntil: 0, tooEarly: 0, outside: [] });
      played = await run(command, { url: wire.url });
      if (!wire.state.outside.length) break;
      // Something broke that we didn't break. That says nothing about your program, so ask again.
      if (tries < 5) { console.log(`  (not us: ${wire.state.outside[0]}. Asking again in 6 seconds.)`); await pause(6000); }
    }
    const { code, out, err, seconds } = played;
    if (fault === "none") { healthy = code === 0 && out ? out.split("\n").pop() : null; if (!healthy) { console.log(`Your program fails even when nothing is broken: ${(err || out).split("\n").pop().slice(0, 200)}`); wire.close(); process.exit(2); } }
    const right = code === 0 && Boolean(out) && alike(healthy, out.split("\n").pop()) && !wire.state.tooEarly;
    if (!right) wrong++;
    console.log(`${says}\n  ${right ? "RIGHT" : code === 0 ? "WRONG" : "NO ANSWER"} in ${seconds} s: ${(out || err).split("\n").pop().slice(0, 220)}${wire.state.tooEarly ? "  (asked again too early)" : ""}${wire.state.outside.length ? `  (not us: ${wire.state.outside[0]})` : ""}`);
    await pause(1500);
  }
  wire.close();
  console.log(wrong ? `\n${wrong} of ${Object.keys(FAULTS).length} went wrong.` : `\nAll ${Object.keys(FAULTS).length} went right.`);
  process.exitCode = wrong ? 1 : 0;
}
