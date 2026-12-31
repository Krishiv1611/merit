#!/usr/bin/env node
/**
 * See your own app lose a service, and then keep going. One file, no dependencies, Node 22 or newer.
 *
 *   node merit.mjs try -- node app.mjs        breaks each service your app reads from, without and with an understudy
 *   node merit.mjs run -- npm start           keeps an understudy ready while your app runs
 *
 * It stands between your app and Produck, on this computer only (127.0.0.1). It changes no file. It never prints or
 * keeps your key, your code or a reply. `try` blocks every Produck call that could send, pay or change something.
 * `run` passes those on once, untouched. Only the reads listed in SERVICES ever get a stand-in.
 *
 * From Merit, https://merit-theta-six.vercel.app
 */
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { createInterface } from "node:readline/promises";
import { pathToFileURL } from "node:url";

const PRODUCK = "https://agentic.tryproduck.com";

/**
 * Every service that can be replaced, or can replace. Two of the same `kind` can stand in for each other:
 *   read   the app's request → what it asks for, or null when it uses an option that the others can't match
 *   whole  is everything there that the app may rely on? An honest empty answer is whole.
 *   ask, take   how to put the question to this service, and what it answered
 *   give   an answer, in exactly this service's own shape
 *   proven: false   not right often enough when we tested it, so it isn't used
 * These run inside Produck, so they refer to nothing outside themselves.
 */
export const SERVICES = {
  "frankfurter:get:/rate/{base}/{quote}": {
    name: "Frankfurter", kind: "rate",
    read: (r) => (r.path_params?.base && r.path_params?.quote && !Object.keys(r.query ?? {}).length ? { from: r.path_params.base, to: r.path_params.quote } : null),
    whole: (b) => typeof b.rate === "number",
    ask: ({ from, to }) => ({ route_id: "frankfurter:get:/rate/{base}/{quote}", path_params: { base: from, quote: to } }),
    take: (b) => (b.rate > 0 ? { rate: b.rate, date: b.date } : null),
    give: ({ rate, date }, { from, to }) => ({ date, base: from, quote: to, rate }),
  },
  "coingecko:get:/simple/price": {
    name: "CoinGecko", kind: "rate",
    ask: ({ from, to }) => ({ route_id: "coingecko:get:/simple/price", query: { ids: "bitcoin", vs_currencies: `${from},${to}`.toLowerCase(), precision: "full", include_last_updated_at: "true" } }),
    take: (b, { from, to }) => { const c = b.bitcoin ?? {}, x = c[from.toLowerCase()], y = c[to.toLowerCase()]; return x > 0 && y > 0 && Date.now() / 1000 - c.last_updated_at < 3600 ? { rate: Number((y / x).toPrecision(6)), date: new Date(c.last_updated_at * 1000).toISOString().slice(0, 10) } : null; },
  },
  "open-meteo-geocoding:get:/v1/search": {
    name: "Open-Meteo Geocoding", kind: "place",
    lacks: "time zone, population, region",
    read: (r) => { const q = r.query ?? {}; return q.name && Object.keys(q).every((k) => ["name", "count"].includes(k) || (k === "language" && q[k] === "en") || (k === "format" && q[k] === "json")) ? { city: q.name } : null; },
    whole: (b) => b.results === undefined || (Array.isArray(b.results) && b.results.every((p) => p.name && typeof p.latitude === "number")),
    give: (p) => ({ results: [{ name: p.city, latitude: p.lat, longitude: p.lon, country_code: p.code, country: p.country }] }),
  },
  "wikipedia:get:/page/summary/{title}": {
    name: "Wikipedia", kind: "place",
    ask: ({ city }) => ({ route_id: "wikipedia:get:/page/summary/{title}", path_params: { title: city.trim().replace(/ /g, "_") } }),
    take: (b) => {
      if (b.type !== "standard" || !b.coordinates) return null;
      const names = { England: "GB", Scotland: "GB", Wales: "GB", "Northern Ireland": "GB", "U.S.": "US", USA: "US", "South Korea": "KR", "Czech Republic": "CZ", Turkey: "TR", Myanmar: "MM" }, region = new Intl.DisplayNames("en", { type: "region", fallback: "none" });
      for (let n = 0; n < 676; n++) { const c = String.fromCharCode(65 + (n / 26 | 0), 65 + n % 26), name = region.of(c); if (name) names[name] ??= new Intl.Locale(`und-${c}`).region; }
      const last = (text) => Object.entries(names).map(([name, c]) => [` ${text} `.search(new RegExp(`[ ,(]${name.replace(/\W/g, "\\$&")}[ ,.)]`)), name.length, c]).filter(([at]) => at >= 0).sort((x, y) => y[0] - x[0] || y[1] - x[1])[0]?.[2];
      const code = last(b.description ?? "") ?? names[b.title] ?? last((b.extract ?? "").split(/(?<=[a-z]{3})\. /)[0]);
      return code ? { city: b.title.split(",")[0], code, country: region.of(code), lat: b.coordinates.lat, lon: b.coordinates.lon } : null;
    },
  },
  "tavily:post:/search": {
    name: "Tavily", kind: "search", paid: true, text: true,
    lacks: "its scores",
    read: (r) => { const b = r.body ?? {}; return b.query && Object.keys(b).every((k) => ["query", "max_results", "search_depth"].includes(k) || (k === "topic" && b[k] === "general") || (/^include_/.test(k) && b[k] === false)) ? { query: b.query, count: b.max_results ?? 5 } : null; },
    whole: (b) => Array.isArray(b.results) && b.results.every((x) => x.url && typeof x.content === "string"),
    ask: ({ query, count }) => ({ route_id: "tavily:post:/search", body: { query, max_results: Math.min(count, 20) } }),
    take: (b) => (b.results?.length ? b.results.map((x) => ({ title: x.title, url: x.url, text: x.content })) : null),
    give: (all, { query }) => ({ query, answer: null, follow_up_questions: null, images: [], results: all.map((x, n) => ({ title: x.title, url: x.url, content: x.text, raw_content: null, score: Number((1 - n / 100).toFixed(2)) })), response_time: 0, request_id: "understudy" }),
  },
  "firecrawl:post:/search": {
    name: "Firecrawl", kind: "search", paid: true, text: true,
    read: (r) => { const b = r.body ?? {}; return b.query && Object.keys(b).every((k) => ["query", "limit"].includes(k)) ? { query: b.query, count: b.limit ?? 10 } : null; },
    whole: (b) => Array.isArray(b.data?.web),
    ask: ({ query, count }) => ({ route_id: "firecrawl:post:/search", body: { query, limit: Math.min(count, 20) } }),
    take: (b) => (b.data?.web?.length ? b.data.web.map((x) => ({ title: x.title, url: x.url, text: x.description ?? "" })) : null),
    give: (all) => ({ success: true, id: "understudy", data: { web: all.map((x, n) => ({ url: x.url, title: x.title, description: x.text, position: n + 1 })) } }),
  },
  "exa:post:/search": {
    // Sends titles and links only, so it can be replaced, but it never replaces one whose text an app may read.
    name: "Exa", kind: "search", paid: true, text: false,
    read: (r) => { const b = r.body ?? {}; return b.query && Object.keys(b).every((k) => ["query", "numResults", "type"].includes(k)) ? { query: b.query, count: b.numResults ?? 10 } : null; },
    whole: (b) => Array.isArray(b.results) && b.results.every((x) => x.url),
    give: (all) => ({ requestId: "understudy", resolvedSearchType: "", results: all.map((x) => ({ id: x.url, title: x.title, url: x.url })), searchTime: 0 }),
  },
  "firecrawl:post:/scrape": {
    name: "Firecrawl", kind: "page", paid: true,
    lacks: "links and the marks of headings, because it sends plain text",
    read: (r) => { const b = r.body ?? {}; return b.url && Object.keys(b).every((k) => ["url", "formats", "onlyMainContent"].includes(k)) && JSON.stringify(b.formats ?? ["markdown"]) === '["markdown"]' ? { url: b.url } : null; },
    whole: (b) => Boolean(b.data?.markdown),
    ask: ({ url }) => ({ route_id: "firecrawl:post:/scrape", body: { url, formats: ["markdown"] } }),
    take: (b, { url }) => (b.data?.markdown ? { url, title: b.data.metadata?.title ?? "", text: b.data.markdown } : null),
    give: (p) => ({ success: true, data: { markdown: p.text, metadata: { title: p.title, url: p.url, sourceURL: p.url, statusCode: 200 } } }),
  },
  "tavily:post:/extract": {
    name: "Tavily", kind: "page", paid: true,
    read: (r) => { const b = r.body ?? {}, u = [b.urls ?? []].flat(); return u.length === 1 && Object.keys(b).every((k) => ["urls", "extract_depth", "format"].includes(k)) ? { url: u[0] } : null; },
    whole: (b) => Boolean(b.results?.[0]?.raw_content),
    ask: ({ url }) => ({ route_id: "tavily:post:/extract", body: { urls: [url] } }),
    take: (b, { url }) => (b.results?.[0]?.raw_content ? { url, title: b.results[0].title ?? "", text: b.results[0].raw_content } : null),
    give: (p) => ({ results: [{ url: p.url, title: p.title, raw_content: p.text, images: [] }], failed_results: [], response_time: 0, request_id: "understudy" }),
  },
  "exa:post:/contents": {
    // Missed what a page says in 2 of 12, so it never stands in for the others.
    name: "Exa", kind: "page", paid: true,
    read: (r) => { const b = r.body ?? {}, u = [b.urls ?? b.ids ?? []].flat(); return u.length === 1 && b.text === true && Object.keys(b).every((k) => ["urls", "ids", "text"].includes(k)) ? { url: u[0] } : null; },
    whole: (b) => Boolean(b.results?.[0]?.text),
    give: (p) => ({ request_id: "understudy", results: [{ id: p.url, url: p.url, title: p.title, text: p.text, author: null }], statuses: [{ id: p.url, status: "success" }], searchTime: 0 }),
  },
};
/** Reads that use POST. Every GET is a read too. Anything else might send, pay or change something. */
export const READS = [...Object.keys(SERVICES).filter((id) => id.includes(":post:")), "exa:post:/answer", "exa:post:/findSimilar", "osv:post:/v1/query", "osv:post:/v1/querybatch", "parallel:post:/v1/images/search"];

/** The ways a service lets you down. */
export const FAULTS = {
  down: "is down",
  busy: "says: too many requests",
  hidden: "says 200, with a failure inside",
  failed: "failed inside Produck",
  cut: "sends half a reply",
  missing: "leaves out the answer",
  hang: "never answers",
};

/** Runs inside Produck, around the app's own code. Refers to nothing outside itself. */
async function inside(real, load, SERVICES, opt) {
  const notes = { calls: [], caught: 0, stoodIn: [], couldnt: [], outside: [], heard: [], blocked: null };
  const soon = (ms, promise) => { let timer; return Promise.race([promise, new Promise((_, no) => { timer = setTimeout(() => no(new Error("no answer in time")), ms); })]).finally(() => clearTimeout(timer)); };
  /** Why a reply can't be used, or "". A 4xx is about the question, not the service, so the app should see it. */
  const wrong = (raw, me) => {
    if (!raw) return "sent nothing";
    if (raw.error) return /preflight|unauth|not_found|invalid/i.test(String(raw.error)) ? "" : `failed: ${String(raw.error).slice(0, 60)}`;
    const { status, body } = raw;
    if (status === 429) return "is busy";
    if (status === 402 || status === 408 || status >= 500 || !status) return `answered ${status}`;
    if (status >= 400) return "";
    if (raw.body_truncated) return "sent half a reply";
    const names = body && typeof body === "object" && !Array.isArray(body) ? Object.keys(body) : [];
    if (names.length && names.every((n) => ["message", "error", "errors", "detail", "code", "status", "success", "ok", "request_id"].includes(n)) && (body.message || body.error || body.errors || body.detail)) return "said it worked, but sent an error";
    return me?.whole && !me.whole(body ?? {}) ? "left out the answer" : "";
  };
  const FAULT = { down: { status: 503, headers: {}, body: { error: "unavailable" } }, busy: { status: 429, headers: { "retry-after": "60" }, body: { error: "rate limited" } }, hidden: { status: 200, headers: {}, body: { message: "Service temporarily unavailable" } }, failed: { status: 502, headers: {}, body: { error: "composio_tool_failed" } }, cut: { status: 200, headers: {}, body: '{"results":[{"ti', body_truncated: true }, missing: { status: 200, headers: {}, body: {} } };

  const call = async (r) => {
    const id = String(r?.route_id), me = SERVICES[id];
    notes.calls.push(id);
    if (opt.readsOnly && !/^[^:]+:get:/.test(id) && !opt.reads.includes(id)) { notes.blocked = id; throw new Error(`Merit didn't let ${id} through: it may send or change something`); }
    const faulted = opt.down.includes(id.split(":")[0]);
    let raw, thrown, going;
    if (faulted) {
      notes.caught++;
      if (opt.fault === "hang") { await new Promise((done) => setTimeout(done, opt.timeoutMs)); thrown = new Error("no answer in time"); }
      else raw = { route_id: id, body_truncated: false, validation_warnings: [], ...FAULT[opt.fault] };
    } else {
      going = real.call(r);
      try { raw = await (opt.protect && me?.read ? soon(opt.timeoutMs, going) : going); } catch (error) { thrown = error; }
    }
    const why = thrown ? String(thrown.message ?? thrown) : wrong(raw, me);
    if (!why) return raw;
    if (!faulted) notes.outside.push(`${id} ${why}`);
    // A service that is only slow may still answer. With nobody to stand in, go on listening: never make it worse.
    const asItIs = async () => { if (thrown && going) return going; if (thrown) throw thrown; return raw; };
    if (!opt.protect || !me?.read) return asItIs();
    const asked = me.read(r);
    if (!asked) { notes.couldnt.push(`${me.name} was asked with an option that no stand-in can match`); return asItIs(); }
    let busy = 0;
    for (const again of [false, true]) {
      if (again) { if (!busy) break; await new Promise((done) => setTimeout(done, busy * 1000 + 100)); busy = 0; }
      for (const [route, it] of Object.entries(SERVICES)) {
        if (route === id || it.kind !== me.kind || !it.ask || (me.text && !it.text) || (it.proven === false && !opt.unproven)) continue;
        if (it.paid && !opt.paid) { if (!again) notes.couldnt.push(`${it.name} could stand in, but costs credits: add --paid`); continue; }
        const question = it.ask(asked), key = JSON.stringify(question);
        try {
          if (opt.down.includes(route.split(":")[0])) throw new Error("is down too");
          const reply = opt.heard[key] ?? (await soon(opt.timeoutMs, real.call(question)));
          const bad = wrong(reply, it), wait = Number(reply?.headers?.["retry-after"]);
          if (bad === "is busy" && wait <= 5) busy = Math.max(busy, wait);
          const answer = bad || reply.status >= 400 ? null : it.take(reply.body, asked);
          if (!answer) { notes.outside.push(`${route} ${bad || "had no answer"}`); continue; }
          if (JSON.stringify(reply).length < 5000) notes.heard.push([key, reply]);
          notes.stoodIn.push({ for: me.name, by: it.name, lacks: me.lacks ?? "" });
          return { route_id: id, status: 200, headers: { "content-type": "application/json", "x-understudy": route }, body: me.give(answer, asked), body_truncated: false, validation_warnings: [], latency_ms: reply.latency_ms ?? 0 };
        } catch (error) { notes.outside.push(`${route} ${error.message}`); }
      }
    }
    return asItIs();
  };
  try { return { __merit: notes, value: (await load({ ...real, search: (...x) => real.search(...x), getRoute: (...x) => real.getRoute(...x), call })()) ?? null }; }
  catch (error) { return { __merit: notes, error: String(error?.message ?? error) }; }
}

const text = (value) => (typeof value === "function" ? String(value) : value && typeof value === "object" ? `{${Object.entries(value).map(([k, v]) => `${JSON.stringify(k)}:${text(v)}`).join(",")}}` : JSON.stringify(value));
const LONGEST = 32_000;
/** The app's code with our call around Produck's. Null when it can't be done safely: then it goes on untouched. */
export function wrap(code, { down = [], fault = "down", protect = true, paid = false, unproven = false, readsOnly = false, timeoutMs = 6000, heard = {} } = {}) {
  const own = String(code).trim().replace(/;+$/, "");
  try { new Function(`return (${own});`); } catch { return null; }
  const all = (kept) => `async () => (${inside})(produck, (produck) => (${own}), ${text(SERVICES)}, ${JSON.stringify({ down, fault, protect, paid, unproven, readsOnly, timeoutMs, reads: READS, heard: kept })})`;
  const full = all(heard);
  if (full.length <= LONGEST) return full;
  const short = all({});
  return short.length <= LONGEST ? short : null;
}

/** Takes our notes out of a reply again, so that the app sees exactly what Produck would have sent. */
function unwrap(body, onNotes) {
  const lines = body.startsWith("{") ? null : body.split("\n");
  const at = lines?.findIndex((l) => l.startsWith("data:")) ?? -1;
  const message = JSON.parse(lines ? lines[at].slice(5) : body);
  const run = message.result?.structuredContent ?? message;
  if (!run?.result?.__merit) return body;
  const { __merit: notes, value = null, error = null } = run.result;
  onNotes(notes);
  run.result = value; run.error = error;
  if (message.result?.structuredContent) {
    message.result.content = [{ type: "text", text: JSON.stringify(run) }];
    if (error || value?.status >= 400) message.result.isError = true; else delete message.result.isError;
    if (notes.stoodIn.length) message.result._meta = { ...message.result._meta, "merit/understudy": notes.stoodIn.map(({ for: a, by }) => `${by} for ${a}`) };
  }
  if (!lines) return JSON.stringify(message);
  lines[at] = `data: ${JSON.stringify(message)}`;
  return lines.join("\n");
}

/** Is this a request that can't send anything, or one whose code we can look into? Everything else is stopped during a try. */
function known(method, path, message) {
  if (method === "GET") return true;
  if (method !== "POST" || !message || typeof message !== "object" || Array.isArray(message)) return false;
  if (path === "/mcp") {
    if (["initialize", "ping", "tools/list", "server/discover"].includes(message.method) || String(message.method).startsWith("notifications/")) return true;
    return message.method === "tools/call" && ["search", "execute"].includes(message.params?.name) && typeof message.params.arguments?.code === "string";
  }
  return /^\/api\/v1\/(search(\/code)?|execute)$/.test(path) && (path.includes("search") || typeof message.code === "string");
}
/** For tests: something on this computer that plays Produck. Any other address is ignored. */
const tested = /^http:\/\/127\.0\.0\.1:\d+$/.test(process.env.MERIT_UPSTREAM ?? "") ? process.env.MERIT_UPSTREAM : undefined;
/** Stands between an app and Produck, on this computer only. `state` can be changed while it runs. */
export async function between(state, { upstream = tested ?? PRODUCK, port = 0, onNotes = () => {} } = {}) {
  const server = createServer((request, response) => {
    const parts = [];
    request.on("data", (part) => parts.push(part));
    request.on("end", async () => {
      const refuse = (status, why) => { response.writeHead(status, { "content-type": "application/json" }); response.end(JSON.stringify({ error: `merit.mjs: ${why}` })); };
      if (!/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(request.headers.host ?? "")) return refuse(403, "only this computer may use this address");
      let body = Buffer.concat(parts).toString(), wrapped = false;
      if (state.readsOnly) {
        let message = null;
        try { message = JSON.parse(body); } catch {}
        if (!known(request.method, request.url.split("?")[0].replace(/\/$/, ""), message)) { state.stopped = `${request.method} ${request.url.split("?")[0]}`; return refuse(400, "this request can't be read, so it isn't sent during a try"); }
      }
      try {
        const message = JSON.parse(body);
        const holder = message.method === "tools/call" && message.params?.name === "execute" ? message.params.arguments : /\/execute\/?$/.test(request.url.split("?")[0]) ? message : null;
        const code = holder && typeof holder.code === "string" ? wrap(holder.code, state) : null;
        if (code) {
          state.runs = (state.runs ?? 0) + 1;
          if (state.fault === "hang" && !state.protect && state.down?.length) {
            // Produck gives up on a run after 15 seconds, with these words. No need to keep it waiting too.
            await new Promise((done) => setTimeout(done, state.givesUpMs ?? 15_000));
            const run = { result: null, error: "The operation was aborted due to timeout", logs: [], latency_ms: 15_000 };
            onNotes({ calls: [], caught: 1, stoodIn: [], couldnt: [], outside: [], heard: [], blocked: null });
            response.writeHead(200, { "content-type": "application/json" });
            return void response.end(JSON.stringify(message.method ? { jsonrpc: "2.0", id: message.id, result: { content: [{ type: "text", text: JSON.stringify(run) }], structuredContent: run, isError: true } } : run));
          }
          holder.code = code; body = JSON.stringify(message); wrapped = true;
        }
      } catch {}
      // Nothing that runs code goes out during a try without our wrapper around it, whatever went wrong above.
      if (state.readsOnly && !wrapped && request.method === "POST" && /"name"\s*:\s*"execute"|\/execute/.test(body + request.url)) { state.stopped = "code that is too long, or that can't be read"; return refuse(400, "this code can't be read, so it isn't sent during a try"); }
      const headers = Object.fromEntries(Object.entries(request.headers).filter(([k]) => !["host", "connection", "content-length", "accept-encoding", "transfer-encoding", "keep-alive"].includes(k)));
      let reply, sent;
      // Once, and never again: if it gets lost, nobody knows what already happened.
      try { reply = await fetch(upstream + request.url, { method: request.method, headers, redirect: "manual", ...(!["GET", "HEAD"].includes(request.method) && { body }) }); sent = await reply.text(); }
      catch { state.onTrouble?.("Produck couldn't be reached"); return refuse(502, "Produck couldn't be reached"); }
      if (reply.status >= 500) state.onTrouble?.(`Produck answered ${reply.status}`);
      if (wrapped && reply.ok) try { sent = unwrap(sent, (notes) => { for (const [key, heard] of notes.heard) if (state.keepHeard) (state.heard ??= {})[key] = heard; onNotes(notes); }); } catch {}
      response.writeHead(reply.status, Object.fromEntries(["content-type", "mcp-session-id", "www-authenticate", "retry-after", "location"].flatMap((k) => (reply.headers.get(k) ? [[k, reply.headers.get(k)]] : []))));
      response.end(sent);
    });
  });
  await new Promise((done, no) => { server.once("error", no); server.listen(port, "127.0.0.1", done); });
  return { url: `http://127.0.0.1:${server.address().port}`, close: () => { server.closeAllConnections(); server.close(); } };
}

/** How a program finds us. Node programs load this file first, so even a written-in address comes here. */
function reach(url, names = []) {
  const env = { ...process.env, MERIT_LOCAL: url, NODE_OPTIONS: `${process.env.NODE_OPTIONS ?? ""} --import=${import.meta.url}`.trim() };
  const here = (name, path) => { let own = ""; try { own = new URL(process.env[name]).pathname.replace(/\/$/, ""); } catch {} env[name] = url + (own || path); };
  for (const name of ["PRODUCK_URL", "PRODUCK_MCP_URL", "PRODUCK_ENDPOINT", "PRODUCK_MCP_ENDPOINT", ...names]) here(name, "/mcp");
  for (const name of ["PRODUCK_BASE_URL", "PRODUCK_API_URL", "PRODUCK_API_BASE"]) here(name, "/api/v1");
  return env;
}
const start = (command, env, cwd) => {
  const windows = process.platform === "win32", quoted = command.map((part) => (/[\s"]/.test(part) ? `"${part.replace(/"/g, '\\"')}"` : part)).join(" ");
  const child = windows ? spawn(quoted, { env, cwd, shell: true }) : spawn(command[0], command.slice(1), { env, cwd, detached: true });
  const stop = () => { if (child.exitCode !== null) return; if (windows) spawn("taskkill", ["/pid", String(child.pid), "/T", "/F"], { stdio: "ignore" }); else try { process.kill(-child.pid); } catch {} };
  return { child, stop };
};
const play = (command, env, { cwd, longestMs }) => new Promise((done) => {
  const began = Date.now(), { child, stop } = start(command, env, cwd);
  let out = "", err = "", late = false;
  const timer = setTimeout(() => { late = true; stop(); }, longestMs);
  child.stdout.on("data", (d) => (out += d)); child.stderr.on("data", (d) => (err += d));
  const end = (code) => { clearTimeout(timer); done({ code, late, out: out.trim(), err: err.trim(), seconds: (Date.now() - began) / 1000 }); };
  child.on("error", (error) => { err += error.message; end(1); });
  child.on("close", end);
});

const NUMBER = /-?\d[\d,]*(?:\.\d+)?/g;
/** Who answered may differ. An app that names its backup is being honest, not wrong. */
const WHO = /\b(frankfurter|coingecko|open-?meteo([- ]geocoding)?|wikipedia|exa|tavily|firecrawl)\b/gi;
/** The same words, and numbers within 2% of each other. */
export function alike(a, b) {
  [a, b] = [a.replace(WHO, "@"), b.replace(WHO, "@")];
  const numbers = (s) => (s.match(NUMBER) ?? []).map((n) => Number(n.replace(/,/g, "")));
  const [x, y] = [numbers(a), numbers(b)];
  return a.replace(NUMBER, "#") === b.replace(NUMBER, "#") && x.length === y.length && x.every((n, i) => n === y[i] || Math.abs(n - y[i]) <= 0.02 * Math.max(Math.abs(n), Math.abs(y[i])));
}
/** How a run ended: "right", "wrong" or "unknown", and why. */
export function judge(ended, healthy, { expect, kind }) {
  if (ended.late) return ["wrong", `still waiting after ${Math.round(ended.seconds)} s`];
  if (ended.code !== 0) return ["wrong", `stopped with: ${blame(ended)}`];
  if (!ended.out) return ["wrong", "printed nothing"];
  if (expect) return ended.out.toLowerCase().includes(expect.toLowerCase()) ? ["right", `has “${expect}”`] : ["wrong", `doesn't have “${expect}”`];
  if (kind !== "rate" && kind !== "place") return ["unknown", "look at it yourself, or add --expect"];
  return alike(ended.out, healthy.out) ? ["right", "same as when all is well"] : ["wrong", `now says ${ended.out.split("\n").pop().slice(0, 90)}`];
}

const canReplace = (id) => Boolean(SERVICES[id]?.read) && Object.entries(SERVICES).some(([route, it]) => route !== id && it.kind === SERVICES[id].kind && it.ask && it.proven !== false && !(SERVICES[id].text && !it.text));
const say = (line = "") => console.log(line);
/** The line that says what went wrong, not the code around it. */
const blame = ({ err, out }) => { const lines = `${err}\n${out}`.split("\n").map((l) => l.trim()).filter(Boolean); return (lines.find((l) => /^(Uncaught )?[\w.]*(Error|Exception)\b.*:/.test(l)) ?? lines.find((l) => /error|cannot|failed|no answer/i.test(l)) ?? lines[0] ?? "no message").slice(0, 100); };
const last = (ended) => (ended.out.split("\n").filter(Boolean).pop() ?? "").slice(0, 110);
/** Breaks each service an app reads from. Returns 0 when every protected ending is right, 1 when one isn't, 2 when nothing was proven. */
export async function tryOn(command, { paid = false, expect, all = false, asIs = false, visit, env: names = [], cwd, upstream, timeoutMs = 6000, longestMs = 40_000, givesUpMs, repeats = 2 } = {}) {
  let notes = [], trouble = [];
  const state = { protect: false, paid, readsOnly: true, timeoutMs, givesUpMs, down: [], heard: {}, keepHeard: true, onTrouble: (t) => trouble.push(t) };
  const wire = await between(state, { upstream, onNotes: (n) => notes.push(n) });
  const env = reach(wire.url, names);
  let app;
  const once = async (change) => {
    for (let tries = 0; ; tries++) {
      Object.assign(state, { down: [], protect: false, fault: "down" }, change);
      notes = []; trouble = [];
      const ended = visit ? await look(visit, longestMs) : await play(command, env, { cwd, longestMs });
      // Something really broke that we didn't break. That says nothing about the app, so ask again, a little later.
      const real = [...trouble, ...notes.flatMap((n) => n.outside).filter((o) => /busy|answered 5|in time|timeout/i.test(o))];
      const enough = change.protect && notes.some((n) => n.stoodIn.length);
      if (!real.length || enough || tries === repeats) return { ...ended, notes, real };
      await new Promise((done) => setTimeout(done, upstream ? 20 : 5000));
    }
  };
  try {
    if (visit) {
      app = start(command, env, cwd);
      const until = Date.now() + 60_000;
      while (Date.now() < until && !(await fetch(visit, { signal: AbortSignal.timeout(20_000) }).then(() => true, () => false))) await new Promise((done) => setTimeout(done, 500));
    }
    const healthy = await once({});
    const calls = [...new Set(healthy.notes.flatMap((n) => n.calls))];
    const blocked = healthy.notes.find((n) => n.blocked)?.blocked;
    if (blocked) { say(`\nNot tested. Your app also calls ${blocked}, which may send or change something.\nThat call was stopped before it left. Try a command that only reads.`); return 2; }
    if (state.stopped) { say(`\nNot tested. Your app sent something that I can't look into, so I stopped it before it left: ${state.stopped}`); return 2; }
    if (healthy.late) { say("\nNot tested. Your app was still running. If it is a web app, add --visit http://localhost:3000/the-page."); return 2; }
    if (!calls.length) { say(`\nNot tested. Your app made no Produck call that I could see${healthy.code ? `, and it stopped with: ${blame(healthy)}` : ""}.\nIf it isn't in JavaScript, let it read Produck's address from a setting, and name that setting: --env PRODUCK_URL. Now that would be ${wire.url}/mcp`); return 2; }
    if (healthy.code !== 0) { say(`\nNot tested. Your app fails even when nothing is broken: ${judge(healthy, healthy, {})[1]}`); return 2; }
    say(`\nAll is well\n  ${last(healthy)}\n  It reads from: ${calls.join(", ")}`);
    if (expect && judge(healthy, healthy, { expect })[0] !== "right") { say(`\nNot tested. Even now the answer doesn't have “${expect}”.`); return 2; }

    const covered = calls.filter(canReplace);
    for (const id of calls) if (!canReplace(id)) say(`  Nobody can stand in for ${id} yet. If it fails, your app sees that.`);
    if (!covered.length) { say("\nNot tested. None of these has a tested stand-in."); return 2; }
    const paying = covered.filter((id) => SERVICES[id].paid);
    if (paying.length && !paid && !asIs) { say(`\nNot tested. ${[...new Set(paying.map((id) => SERVICES[id].name))].join(" and ")} can only be replaced by services that cost credits, about half a credit a call.\nTo allow that: node merit.mjs try --paid${expect ? "" : ' --expect "words the answer must have"'} -- …`); return 2; }

    const rows = [];
    for (const service of [...new Set(covered.map((id) => id.split(":")[0]))]) {
      const mine = covered.filter((id) => id.startsWith(`${service}:`)), { name, kind } = SERVICES[mine[0]];
      for (const fault of all ? Object.keys(FAULTS) : ["down"]) {
        // For a search for places, nothing found is an honest answer. It has to be left alone.
        if (fault === "missing" && kind === "place") continue;
        const before = await once({ down: [service], fault });
        const [was, wasWhy] = judge(before, healthy, { expect, kind });
        if (asIs) {
          const result = before.notes.some((n) => n.caught) ? was : "unknown";
          rows.push({ service, fault, was, result });
          say(`\n${name} ${FAULTS[fault]}\n  ${{ right: "GOES ON", wrong: "BREAKS", unknown: "UNPROVEN" }[result]}  ${result === "right" ? last(before) : wasWhy}`);
          if (result !== "right" && before.real.length) say(`  Not our doing: ${before.real[0]}`);
          continue;
        }
        const after = await once({ down: [service], fault, protect: true });
        const [is, why] = judge(after, healthy, { expect, kind });
        const by = [...new Set(after.notes.flatMap((n) => n.stoodIn).map((s) => s.by))];
        const caught = after.notes.some((n) => n.caught);
        const result = !caught ? "unknown" : is === "right" && !by.length ? "unknown" : is;
        rows.push({ service, fault, was, result });
        say(`\n${name} ${FAULTS[fault]}`);
        say(`  as it is    ${was === "right" ? "KEEPS GOING" : was === "unknown" ? "ANSWERS" : "BREAKS"}  ${was === "wrong" ? wasWhy : last(before)}`);
        say(`  with Merit  ${{ right: "GOES ON", wrong: "BREAKS", unknown: "UNPROVEN" }[result]}  ${by.length ? `${by.join(", ")} stood in. ` : ""}${result === "right" ? last(after) : why}`);
        for (const note of new Set(after.notes.flatMap((n) => n.couldnt))) say(`              ${note}`);
        const lacks = after.notes.flatMap((n) => n.stoodIn).find((s) => s.lacks)?.lacks;
        if (lacks && fault === "down") say(`              A stand-in for ${name} doesn't have: ${lacks}.`);
        if (result !== "right" && after.real.length) say(`              Not our doing: ${after.real[0]}`);
      }
    }
    const good = rows.filter((r) => r.result === "right").length, unknown = rows.some((r) => r.result === "unknown");
    const code = rows.some((r) => r.result === "wrong") ? 1 : unknown ? 2 : 0;
    say(`\n${good} of ${rows.length} went on.${asIs ? "" : ` As it is, ${rows.filter((r) => r.was === "right").length} of ${rows.length}.`}`);
    if (code === 0) {
      const day = new Date().toISOString().slice(0, 10);
      say(`\nFor your README, if you like. It is your own statement, and nothing was sent anywhere:\n  [![The show goes on: ${good} of ${rows.length}](https://merit-theta-six.vercel.app/goes-on.svg)](https://merit-theta-six.vercel.app) ${good} of ${rows.length} failures survived, ${day}`);
      say(`  ${JSON.stringify({ tested: day, survived: good, of: rows.length, services: [...new Set(rows.map((r) => r.service))], faults: [...new Set(rows.map((r) => r.fault))], with: asIs ? "its own backup" : "merit.mjs 1" })}`);
      if (!asIs) say(`\nTo keep it on: node merit.mjs run${paid ? " --paid" : ""} -- ${command.join(" ")}`);
    }
    if (unknown) say("\nUnproven isn't a pass. Add --expect \"words the answer must have\".");
    return code;
  } finally { app?.stop(); wire.close(); }
}
async function look(url, longestMs) {
  const began = Date.now();
  try { const r = await fetch(url, { signal: AbortSignal.timeout(longestMs), headers: { "cache-control": "no-cache" } }); const page = (await r.text()).replace(/<(script|style)[\s\S]*?<\/\1>/gi, " ").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim(); return { code: r.status < 400 ? 0 : 1, late: false, out: page, err: `the page answered ${r.status}`, seconds: (Date.now() - began) / 1000 }; }
  catch (error) { return { code: 1, late: /abort|timeout/i.test(error.name + error.message), out: "", err: error.message, seconds: (Date.now() - began) / 1000 }; }
}

/** Keeps an understudy ready while an app runs. Without a command, it only listens. */
async function runWith(command, { paid, port, unplug = [], env: names }) {
  const wire = await between({ protect: true, paid, down: unplug, fault: "down" }, { port, onNotes: (n) => {
    for (const s of n.stoodIn) say(`[merit] ${s.for} let us down. ${s.by} stood in.${s.lacks ? ` Without: ${s.lacks}.` : ""}`);
    if (!n.stoodIn.length) for (const c of new Set(n.couldnt)) say(`[merit] ${c}`);
  } });
  if (!command.length) return void say(`Listening. Use these instead of Produck's own addresses:\n  ${wire.url}/mcp\n  ${wire.url}/api/v1\nFor an agent: claude mcp add --transport http produck ${wire.url}/mcp --header "Authorization: Bearer <your key>"`);
  const { child, stop } = start(command, reach(wire.url, names));
  child.stdout.pipe(process.stdout); child.stderr.pipe(process.stderr); process.stdin.pipe(child.stdin);
  process.on("SIGINT", stop); process.on("SIGTERM", stop);
  child.on("close", (code) => { wire.close(); process.exit(code ?? 0); });
}

const HELP = `node merit.mjs try [--all] [--as-is] [--paid] [--expect "words"] [--visit url] [--env NAME] [--yes] -- <command>
node merit.mjs run [--paid] [--unplug service] [--port 8788] [--env NAME] [-- <command>]

try   Runs your command a few times, with each service it reads from down: as it is, and with an understudy.
      --all     every way a service can fail, not only "down"
      --as-is   only as it is, for an app that has its own backup
      --paid    let services stand in that cost credits, about half a credit a call
      --expect  words that a right answer has. Needed for searches and web pages
      --visit   for a web app: start it once, then open this address each time
run   Keeps an understudy ready while your app runs. --unplug exa takes one away, to see what happens.
--env   the setting from which your app reads Produck's address, if it isn't in JavaScript
Ends with 0 when everything went on, 1 when something broke, 2 when nothing was proven.`;

if (process.env.MERIT_LOCAL && process.argv[1] && import.meta.url !== pathToFileURL(process.argv[1]).href) {
  // Loaded before somebody's own program: its calls to Produck come to us.
  const real = globalThis.fetch;
  globalThis.fetch = (input, init) => {
    const url = String(input?.url ?? input);
    if (!url.startsWith(`${PRODUCK}/`)) return real(input, init);
    const here = process.env.MERIT_LOCAL + url.slice(PRODUCK.length);
    return real(input instanceof Request ? new Request(here, input) : here, init);
  };
} else if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const cut = process.argv.indexOf("--"), words = process.argv.slice(2, cut < 0 ? undefined : cut), command = cut < 0 ? [] : process.argv.slice(cut + 1);
  const has = (name) => words.includes(name), value = (name) => (has(name) ? words[words.indexOf(name) + 1] : undefined), many = (name) => words.flatMap((w, i) => (w === name && words[i + 1] ? words[i + 1].split(",") : []));
  if (words[0] === "try" && command.length) {
    say(`I will run “${command.join(" ")}” about ${has("--all") ? "15" : "3"} times for each service it reads from.\nI only see its calls to Produck, and I stop those that could send or change something.\nAnything it sends, pays or writes elsewhere will really happen again.`);
    let yes = has("--yes");
    if (!yes && process.stdin.isTTY) { const line = createInterface({ input: process.stdin, output: process.stdout }); yes = /^y(es)?$/i.test((await line.question("Go on? (yes) ")).trim()); line.close(); }
    if (!yes) { say("Not started. If it only reads, add --yes."); process.exit(2); }
    process.exit(await tryOn(command, { paid: has("--paid"), expect: value("--expect"), all: has("--all"), asIs: has("--as-is"), visit: value("--visit"), env: many("--env") }));
  } else if (words[0] === "run") await runWith(command, { paid: has("--paid"), port: Number(value("--port") ?? (command.length ? 0 : 8788)), unplug: many("--unplug"), env: many("--env") });
  else { say(HELP); process.exit(words[0] ? 1 : 0); }
}
