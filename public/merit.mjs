#!/usr/bin/env node
/**
 * See your own app lose a service, and then keep going. One file, no dependencies, Node 22 or newer.
 *
 *   node merit.mjs try -- node app.mjs        breaks each service your app reads from, without and with an understudy
 *   node merit.mjs run -- npm start           keeps an understudy ready while your app runs
 *   node merit.mjs rehearse -- npm start      shows the emails it would send on a bad day, and delivers none
 *
 * It stands between your app and Produck, on this computer only (127.0.0.1). It changes no file. It never prints or
 * keeps your key, your code or a reply. `try` blocks every Produck call that could send, pay or change something.
 * `run` passes those on once, untouched. Only the reads listed in SERVICES ever get a stand-in.
 *
 * From Merit, https://merit-theta-six.vercel.app
 */
import { spawn, spawnSync } from "node:child_process";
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
 *   lie    a believable wrong answer, for a test. Only for rates, where a second service can tell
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
    lie: (b) => ({ ...b, rate: Number((b.rate / 100).toPrecision(8)) }),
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
  lies: "says 200, with a wrong number",
};

/** Runs inside Produck, around the app's own code. Refers to nothing outside itself. */
async function inside(real, load, SERVICES, opt) {
  const notes = { calls: [], caught: 0, stoodIn: [], couldnt: [], outside: [], heard: [], blocked: null, outbox: [], held: [], rates: [] };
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

  /** The first service that can answer instead, and its answer. Null when there is none. */
  const instead = async (id, me, asked, patience, quiet) => {
    let busy = 0;
    for (const again of [false, true]) {
      if (again) { if (!busy || quiet) break; await new Promise((done) => setTimeout(done, busy * 1000 + 100)); busy = 0; }
      for (const [route, it] of Object.entries(SERVICES)) {
        if (route === id || it.kind !== me.kind || !it.ask || (me.text && !it.text) || (it.proven === false && !opt.unproven)) continue;
        if (it.paid && !opt.paid) { if (!again && !quiet) notes.couldnt.push(`${it.name} could stand in, but costs credits: add --paid`); continue; }
        const question = it.ask(asked), key = JSON.stringify(question);
        try {
          if (opt.down.includes(route.split(":")[0])) throw new Error("is down too");
          const reply = opt.heard[key] ?? (await soon(patience, real.call(question)));
          const bad = wrong(reply, it), wait = Number(reply?.headers?.["retry-after"]);
          if (bad === "is busy" && wait <= 5) busy = Math.max(busy, wait);
          const answer = bad || reply.status >= 400 ? null : it.take(reply.body, asked);
          if (!answer) { notes.outside.push(`${route} ${bad || "had no answer"}`); continue; }
          if (JSON.stringify(reply).length < 5000) notes.heard.push([key, reply]);
          return { route, it, answer, ms: reply.latency_ms ?? 0 };
        } catch (error) { notes.outside.push(`${route} ${error.message}`); }
      }
    }
    return null;
  };
  /** More than double, or less than half, of what this rate was in our dated table: that can't be right. */
  const impossible = (rate, { from, to }) => { const usual = opt.usual[to] / opt.usual[from]; return usual > 0 && (rate < usual / 2 || rate > usual * 2); };
  const shaped = (id, me, asked, { route, it, answer, ms }, why) => {
    notes.stoodIn.push({ for: me.name, by: it.name, lacks: me.lacks ?? "", ...(why && { why }) });
    if (me.kind === "rate") notes.rates.push({ ...asked, rate: answer.rate });
    return { route_id: id, status: 200, headers: { "content-type": "application/json", "x-understudy": route }, body: me.give(answer, asked), body_truncated: false, validation_warnings: [], latency_ms: ms };
  };
  const hold = (id, why) => { notes.held.push(why); return { route_id: id, status: 503, headers: { "content-type": "application/json", "x-merit": "held" }, body: { error: `Merit held this rate. ${why}` }, body_truncated: false, validation_warnings: [], latency_ms: 0 }; };
  /** A rate needs a second opinion. An error is better than a number that nobody confirms. */
  const checked = async (id, me, asked, raw) => {
    const mine = me.take(raw.body, asked)?.rate, odd = impossible(mine, asked);
    const other = await instead(id, me, asked, Math.min(3000, opt.timeoutMs), true);
    const theirs = other?.answer.rate;
    if (!other) { if (odd) return hold(id, `${me.name} says ${mine}, which can't be right, and nobody else could be asked.`); }
    else if (Math.abs(mine / theirs - 1) > 0.03) {
      const theirsOdd = impossible(theirs, asked);
      if (odd && !theirsOdd) return shaped(id, me, asked, other, `${me.name} said ${mine}, which can't be right`);
      if (odd || !theirsOdd) return hold(id, `${me.name} says ${mine} and ${other.it.name} says ${theirs}. Nobody knows which is right.`);
    }
    notes.rates.push({ ...asked, rate: mine });
    return raw;
  };
  /** While rehearsing: what an app gets back for something that was never sent. */
  const notSent = (id, r) => {
    const b = r?.body ?? {}, n = notes.outbox.length + 1, answer = (status, body) => ({ route_id: id, status, headers: { "content-type": "application/json", "x-rehearsal": "never delivered" }, body, body_truncated: false, validation_warnings: [], latency_ms: 1 });
    if (id !== "resend:post:/emails") { notes.outbox.push({ route: id, request: r, strange: true }); return answer(200, { ok: true, id: `rehearsal-${n}` }); }
    // Resend refuses an email without these, with these words.
    const missing = ["from", "to", "subject"].find((k) => !b[k]);
    if (missing) return answer(422, { statusCode: 422, name: "missing_required_field", message: `Missing \`${missing}\` field.` });
    notes.outbox.push({ route: id, request: r });
    return answer(200, { id: `rehearsal-${n}` });
  };

  const call = async (r) => {
    const id = String(r?.route_id), me = SERVICES[id], service = id.split(":")[0];
    notes.calls.push(id);
    // Decided before anything can leave. What isn't surely a read never reaches Produck's own call.
    if (!/^[^:]+:get:/.test(id) && !opt.reads.includes(id)) {
      if (opt.rehearse) return notSent(id, r);
      if (opt.readsOnly) { notes.blocked = id; throw new Error(`Merit didn't let ${id} through: it may send or change something`); }
    }
    const faulted = opt.down.includes(service);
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
    const asked = me?.read?.(r) ?? null;
    if (!why) {
      if (opt.lies.includes(service) && me?.lie && raw.status < 400) { notes.caught++; raw = { ...raw, body: me.lie(raw.body) }; }
      if (me?.kind === "rate" && asked && raw.status < 400) { if (opt.protect) return checked(id, me, asked, raw); notes.rates.push({ ...asked, rate: raw.body.rate }); }
      // An app may have a stand-in of its own. Remember what that one said, for the comparison.
      if (me?.kind === "rate" && !me.read && opt.rehearse) { const pair = String(r.query?.vs_currencies ?? "").toUpperCase().split(","), coin = Object.values(raw.body ?? {})[0] ?? {}, rate = coin[pair[1]?.toLowerCase()] / coin[pair[0].toLowerCase()]; if (pair.length === 2 && rate > 0) notes.rates.push({ from: pair[0], to: pair[1], rate, own: true }); }
      return raw;
    }
    if (!faulted) notes.outside.push(`${id} ${why}`);
    // A service that is only slow may still answer. With nobody to stand in, go on listening: never make it worse.
    const asItIs = async () => { if (thrown && going) return going; if (thrown) throw thrown; return raw; };
    if (!opt.protect || !me?.read) return asItIs();
    if (!asked) { notes.couldnt.push(`${me.name} was asked with an option that no stand-in can match`); return asItIs(); }
    const other = await instead(id, me, asked, opt.timeoutMs);
    if (!other) return asItIs();
    if (me.kind === "rate" && impossible(other.answer.rate, asked)) return hold(id, `${me.name} ${why}, and ${other.it.name} says ${other.answer.rate}, which can't be right.`);
    return shaped(id, me, asked, other);
  };
  try { return { __merit: notes, value: (await load({ ...real, search: (...x) => real.search(...x), getRoute: (...x) => real.getRoute(...x), call })()) ?? null }; }
  catch (error) { return { __merit: notes, error: String(error?.message ?? error) }; }
}

/** What one dollar was, on that day. Only to tell a possible rate from an impossible one. Written by scripts/catalogue.mjs. */
export const USUAL = /*usual*/{"date":"2026-12-31","rates":{"AED":3.67,"ALL":84,"AMD":357,"ARS":1630,"AUD":1.54,"AZN":1.7,"BAM":1.84,"BDT":125,"BHD":0.376,"BOB":11.8,"BRL":5.7,"CAD":1.44,"CHF":0.868,"CLP":1020,"CNY":6.66,"COP":3450,"CRC":448,"CZK":23.1,"DKK":7.05,"DOP":61.8,"DZD":141,"EGP":53.5,"ETB":162,"EUR":0.942,"FJD":2.33,"GBP":0.786,"GEL":2.58,"GHS":11.8,"GTQ":7.67,"HKD":7.85,"HNL":26.9,"HUF":343,"IDR":18500,"ILS":3.34,"INR":93.6,"ISK":127,"JMD":158,"JOD":0.709,"JPY":163,"KES":130,"KHR":4090,"KRW":1330,"KWD":0.312,"KZT":454,"LAK":22500,"LKR":334,"MAD":10.3,"MDL":18.8,"MKD":57.9,"MMK":2100,"MNT":3630,"MUR":46.7,"MVR":15.4,"MXN":20,"MYR":4.17,"NGN":1390,"NOK":10,"NPR":150,"NZD":1.87,"OMR":0.385,"PEN":3.5,"PGK":4.53,"PHP":64.3,"PKR":276,"PLN":4.19,"PYG":6260,"QAR":3.64,"RON":5.05,"RSD":111,"RUB":83.3,"RWF":1480,"SAR":3.75,"SEK":10.6,"SGD":1.3,"THB":34,"TND":3.14,"TRY":51.8,"TTD":6.78,"TWD":33.1,"TZS":2810,"UAH":45.3,"UGX":4340,"USD":1,"UYU":41.4,"UZS":12300,"VND":26000,"XAF":618,"XOF":618,"ZAR":17.9,"ZMW":22.6}}/*usual*/;
const text = (value) => (typeof value === "function" ? String(value) : value && typeof value === "object" ? `{${Object.entries(value).map(([k, v]) => `${JSON.stringify(k)}:${text(v)}`).join(",")}}` : JSON.stringify(value));
const LONGEST = 32_000;
/** The app's code with our call around Produck's. Null when it can't be done safely: then it goes on untouched. */
export function wrap(code, { down = [], fault = "down", protect = true, paid = false, unproven = false, readsOnly = false, rehearse = false, lies = [], timeoutMs = 6000, heard = {} } = {}) {
  const own = String(code).trim().replace(/;+$/, "");
  try { new Function(`return (${own});`); } catch { return null; }
  const all = (kept) => `async () => (${inside})(produck, (produck) => (${own}), ${text(SERVICES)}, ${JSON.stringify({ down, fault, protect, paid, unproven, readsOnly, rehearse, lies, timeoutMs, reads: READS, usual: USUAL.rates, heard: kept })})`;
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
      const path = request.url.split("?")[0].replace(/\/$/, ""), strict = state.readsOnly || state.rehearse;
      if (path.startsWith("/__merit") || (path === "" && state.local)) return state.local ? void state.local(request, path, body, response) : refuse(404, "nothing here");
      if (strict) {
        let message = null;
        try { message = JSON.parse(body); } catch {}
        if (!known(request.method, path, message)) { state.stopped = `${request.method} ${request.url.split("?")[0]}`; return refuse(400, "this request can't be read, so it isn't sent during a try or a rehearsal"); }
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
      if (strict && !wrapped && request.method === "POST" && /"name"\s*:\s*"execute"|\/execute/.test(body + request.url)) { state.stopped = "code that is too long, or that can't be read"; return refuse(400, "this code can't be read, so it isn't sent during a try"); }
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
function reach(url, names = [], more = {}) {
  const env = { ...process.env, ...more, MERIT_LOCAL: url, NODE_OPTIONS: `${process.env.NODE_OPTIONS ?? ""} --import=${import.meta.url}`.trim() };
  const here = (name, path) => { let own = ""; try { own = new URL(process.env[name]).pathname.replace(/\/$/, ""); } catch {} env[name] = url + (own || path); };
  for (const name of ["PRODUCK_URL", "PRODUCK_MCP_URL", "PRODUCK_ENDPOINT", "PRODUCK_MCP_ENDPOINT", ...names]) here(name, "/mcp");
  for (const name of ["PRODUCK_BASE_URL", "PRODUCK_API_URL", "PRODUCK_API_BASE"]) here(name, "/api/v1");
  return env;
}
/** Language models are asked with POST, but asking them sends nothing to anybody. */
const MODELS = ["api.openai.com", "api.anthropic.com", "generativelanguage.googleapis.com", "openrouter.ai", "api.groq.com", "api.mistral.ai", "api.deepseek.com", "ai-gateway.vercel.sh", "api.together.xyz", "api.x.ai", "api.cohere.com", "api.perplexity.ai"];
/** While rehearsing, what may a program do directly? What we don't know is held. */
export function mayLeave(method, address, allowed = []) {
  const { hostname: host, pathname } = new URL(address);
  if (`https://${host}` === PRODUCK) return "produck";
  if (["GET", "HEAD", "OPTIONS"].includes(method.toUpperCase()) || /^(localhost|127\.\d+\.\d+\.\d+|\[::1\])$/.test(host)) return "pass";
  if (MODELS.includes(host) || allowed.some((a) => host === a || host.endsWith(`.${a}`))) return "pass";
  return host === "api.resend.com" && /^\/emails\/?$/.test(pathname) ? "email" : "held";
}
const MAIL_PORTS = [25, 465, 587, 2525];
/** Runs inside somebody's own Node program, before it. Brings its Produck calls to us, and while rehearsing holds what it sends itself. */
async function watch(local, rehearsing, allowed) {
  const real = globalThis.fetch, { default: http } = await import("node:http"), { default: https } = await import("node:https"), { default: net } = await import("node:net"), { syncBuiltinESMExports } = await import("node:module");
  const plain = http.request, here = new URL(local);
  const report = (what) => real(`${local}/__merit/held`, { method: "POST", body: JSON.stringify(what) }).then((r) => r.json(), () => ({}));
  /** The same, but done before the next line runs: the program may be about to stop. */
  const reportNow = (what) => { const { NODE_OPTIONS: _, ...env } = process.env; spawnSync(process.execPath, ["--input-type=module", "-e", "await fetch(process.env.MERIT_LOCAL + '/__merit/held', { method: 'POST', body: process.env.MERIT_WHAT })"], { env: { ...env, MERIT_LOCAL: local, MERIT_WHAT: JSON.stringify(what) }, timeout: 5000, stdio: "ignore" }); };
  const refused = (address) => new Error(`Merit held a request to ${address} while rehearsing. If it only reads, add --allow ${new URL(address).hostname}`);
  if (rehearsing) await report({ hello: true });
  /** Hosts that a request above was allowed to reach. A connection to any other one, by whatever library, is held. */
  const open = new Set(allowed), hostOf = (address) => new URL(address).hostname;

  globalThis.fetch = async (input, init) => {
    const address = String(input?.url ?? input);
    if (!/^https?:/.test(address)) return real(input, init);
    if (address.startsWith(`${PRODUCK}/`)) { const to = local + address.slice(PRODUCK.length); return real(input instanceof Request ? new Request(to, input) : to, init); }
    if (!rehearsing) return real(input, init);
    const request = new Request(input, init), verdict = mayLeave(request.method, address, allowed);
    if (verdict === "pass") { open.add(hostOf(address)); return real(input, init); }
    const body = await request.text().catch(() => "");
    if (verdict === "email") { const { status = 200, answer } = await report({ email: true, address, body }); return Response.json(answer ?? { id: "rehearsal" }, { status }); }
    await report({ address, method: request.method, body: body.slice(0, 2000) });
    throw refused(address);
  };
  // The older way out, which many libraries still take.
  for (const [module, scheme] of [[http, "http:"], [https, "https:"]]) {
    const own = module.request;
    module.request = function (...args) {
      const [first] = args, given = typeof first === "string" || first instanceof URL ? new URL(first) : null;
      const options = { ...(given && { protocol: given.protocol, hostname: given.hostname, port: given.port, path: given.pathname + given.search }), ...(given ? (typeof args[1] === "object" ? args[1] : {}) : first) }, done = args.find((a) => typeof a === "function");
      const host = String(options.hostname ?? options.host ?? "localhost").replace(/:\d+$/, ""), address = `${options.protocol ?? scheme}//${host}${options.path ?? "/"}`;
      const verdict = mayLeave(options.method ?? "GET", address, allowed);
      if (verdict === "produck") { const headers = { ...options.headers }; for (const k of Object.keys(headers)) if (k.toLowerCase() === "host") delete headers[k]; return plain.call(http, { ...options, protocol: "http:", hostname: here.hostname, host: here.hostname, port: here.port, agent: undefined, headers, servername: undefined }, done); }
      if (!rehearsing || verdict === "pass") { open.add(host); return own.apply(this, args); }
      reportNow({ address, method: options.method, body: "" });
      throw refused(address);
    };
    module.get = function (...args) { const request = module.request(...args); request.end(); return request; };
  }
  if (rehearsing) {
    const connect = net.Socket.prototype.connect;
    net.Socket.prototype.connect = function (...args) {
      const options = Array.isArray(args[0]) ? args[0][0] : args[0], port = Number(options?.port ?? options), host = String(options?.host ?? (typeof args[1] === "string" ? args[1] : "localhost"));
      const mail = MAIL_PORTS.includes(port), web = [80, 443].includes(port) && !/^(localhost|127\.|::1$)/.test(host) && ![...open].some((o) => host === o || host.endsWith(`.${o}`));
      if (!mail && !web) return connect.apply(this, args);
      reportNow({ address: `${mail ? "smtp" : "tls"}://${host}:${port}`, method: mail ? "SMTP" : "CONNECT", body: "" });
      process.nextTick(() => this.destroy(new Error(`Merit held a ${mail ? "mail " : ""}connection to ${host}:${port} while rehearsing${mail ? "" : `. If it only reads, add --allow ${host}`}`)));
      return this;
    };
  }
  syncBuiltinESMExports();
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
      Object.assign(state, { down: [], lies: [], protect: false, fault: "down" }, change);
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
      for (const fault of all ? Object.keys(FAULTS) : ["down", "lies"]) {
        // Only a rate can be told from a wrong one, because a second service gives the same number.
        const lying = fault === "lies";
        if (lying && !mine.some((id) => SERVICES[id].lie)) continue;
        const broken = lying ? { lies: [service] } : { down: [service], fault };
        // For a search for places, nothing found is an honest answer. It has to be left alone.
        if (fault === "missing" && kind === "place") continue;
        const before = await once(broken);
        const [was, wasWhy] = judge(before, healthy, { expect, kind });
        if (asIs) {
          const result = before.notes.some((n) => n.caught) ? was : "unknown";
          rows.push({ service, fault, was, result });
          say(`\n${name} ${FAULTS[fault]}\n  ${{ right: "GOES ON", wrong: "BREAKS", unknown: "UNPROVEN" }[result]}  ${result === "right" ? last(before) : wasWhy}`);
          if (result !== "right" && before.real.length) say(`  Not our doing: ${before.real[0]}`);
          continue;
        }
        const after = await once({ ...broken, protect: true });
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

const JOB = { rate: "Exchange rate", place: "Country of a city", search: "Web search", page: "Reading a page" };
/** An email as somebody would read it. */
function toEmail(b) {
  const words = b.text ?? String(b.html ?? "").replace(/<(style|script)[\s\S]*?<\/\1>/gi, " ").replace(/<br\s*\/?>|<\/(p|div|h\d|li|tr)>/gi, "\n").replace(/<[^>]+>/g, "").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">");
  return { to: [b.to ?? [], b.cc ?? [], b.bcc ?? []].flat().map(String), subject: String(b.subject ?? ""), text: words.split("\n").map((l) => l.replace(/[ \t]+/g, " ").trim()).join("\n").replace(/\n{3,}/g, "\n\n").trim() };
}
/**
 * Compares what an app would have sent. Strict, because it is about real people: the same recipients, as many emails,
 * the same words. A number may differ only by exactly as much as the rate did, within rounding.
 */
export function sameDraft(healthy, now, factors = []) {
  if (!now.length) return { result: "missing", why: "nothing would have been sent" };
  if (now.length !== healthy.length) return { result: now.length > healthy.length ? "extra" : "missing", why: `${now.length} would have been sent, not ${healthy.length}` };
  for (const [n, was] of healthy.entries()) {
    const is = now[n];
    if (JSON.stringify([...was.to].sort()) !== JSON.stringify([...is.to].sort())) return { result: "wrong", why: `it would have gone to ${is.to.join(", ")}` };
    const [a, b] = [was, is].map((d) => `${d.subject}\n${d.text}`), [x, y] = [a, b].map((t) => t.match(NUMBER) ?? []);
    if (a.replace(NUMBER, "#") !== b.replace(NUMBER, "#") || x.length !== y.length) return { result: "wrong", why: "other words" };
    for (const [i, old] of x.entries()) {
      if (old === y[i]) continue;
      const [from, to] = [old, y[i]].map((v) => Number(v.replace(/,/g, ""))), half = 0.6 * 10 ** -(old.split(".")[1]?.length ?? 0);
      if (!factors.some((f) => Math.abs(to - from * f) <= half + Math.abs(from) * 1e-4)) return { result: "wrong", why: `${y[i]} instead of ${old}` };
    }
  }
  return { result: "same", why: "" };
}
/** How much each rate changed between two runs. */
const changed = (before, after) => { const seen = Object.fromEntries(before.map((x) => [`${x.from}${x.to}`, x.rate])); return after.flatMap((x) => (seen[`${x.from}${x.to}`] ? [x.rate / seen[`${x.from}${x.to}`]] : [])); };

/** An app on this computer from which nothing gets delivered. `seen` fills up while it runs. */
export async function rehearsal({ paid = false, allow = [], env: names = [], upstream, port = 0, timeoutMs = 6000, page, onChange = () => {} } = {}) {
  const seen = { emails: [], held: [], notes: [], rates: [], watching: false };
  const state = { rehearse: true, protect: false, paid, timeoutMs, down: [], lies: [], fault: "down", heard: {}, keepHeard: true, onTrouble: (t) => { seen.trouble = t; } };
  const refuse = (response, status, body) => { response.writeHead(status, { "content-type": "application/json" }); response.end(JSON.stringify(body)); };
  let origin = "";
  state.local = (request, path, body, response) => {
    const from = request.headers.origin;
    // Another page in the browser must not give orders here, nor add to what is shown.
    if ((from && from !== origin) || (request.headers["sec-fetch-site"] && !["same-origin", "none"].includes(request.headers["sec-fetch-site"]))) return refuse(response, 403, { error: "not from here" });
    let told = {};
    try { told = JSON.parse(body || "{}"); } catch {}
    if (path !== "/__merit/held" || request.method !== "POST" || from) return page ? void page(request, path, told, response) : refuse(response, 404, {});
    if (told.hello) { seen.watching = true; onChange(); return refuse(response, 200, {}); }
    if (!told.email) { seen.held.push(`${told.method} ${String(told.address).slice(0, 120)}`); onChange(); return refuse(response, 200, {}); }
    let mail = {};
    try { mail = JSON.parse(told.body); } catch {}
    const missing = ["from", "to", "subject"].find((k) => !mail[k]);
    if (missing) return refuse(response, 200, { status: 422, answer: { statusCode: 422, name: "missing_required_field", message: `Missing \`${missing}\` field.` } });
    seen.emails.push({ ...toEmail(mail), by: "Resend, directly" }); onChange();
    refuse(response, 200, { answer: { id: `rehearsal-${seen.emails.length}` } });
  };
  const wire = await between(state, { upstream, port, onNotes: (n) => {
    seen.notes.push(n); seen.rates.push(...n.rates);
    for (const o of n.outbox) if (o.strange) seen.held.push(o.route); else seen.emails.push({ ...toEmail(o.request.body ?? {}), by: "Resend, through Produck" });
    onChange();
  } });
  origin = wire.url;
  return { seen, state, wire, env: reach(wire.url, names, { MERIT_REHEARSE: "1", MERIT_ALLOW: allow.join(",") }), clear: () => Object.assign(seen, { emails: [], held: [], notes: [], rates: [], trouble: undefined }) };
}
const first = (mail) => (mail ? `“${[...mail.text.split("\n").filter((l) => /\d/.test(l)), mail.text, mail.subject].find(Boolean).slice(0, 110)}”` : "nothing");

/** Every service down and every rate lying, without and with Merit, and what the app would have sent each time. */
export async function rehearseCheck(command, { cwd, longestMs = 40_000, repeats = 2, ...options } = {}) {
  const stage = await rehearsal(options), { seen, state } = stage;
  const once = async (change) => {
    for (let tries = 0; ; tries++) {
      Object.assign(state, { down: [], lies: [], protect: false, stopped: undefined }, change);
      stage.clear();
      const ended = await play(command, stage.env, { cwd, longestMs });
      const real = [seen.trouble, ...seen.notes.flatMap((n) => n.outside).filter((o) => /busy|answered 5|in time|timeout/i.test(o))].filter(Boolean);
      const result = { ended, emails: seen.emails, held: seen.held, rates: seen.rates, notes: seen.notes, real };
      if (!real.length || (change.protect && seen.notes.some((n) => n.stoodIn.length)) || tries === repeats) return result;
      await new Promise((done) => setTimeout(done, options.upstream ? 20 : 5000));
    }
  };
  try {
    const healthy = await once({});
    const calls = [...new Set(healthy.notes.flatMap((n) => n.calls))];
    if (state.stopped) { say(`\nNot tested. Your app sent something that I can't look into, so I stopped it: ${state.stopped}`); return 2; }
    if (healthy.ended.late) { say("\nNot tested. Your app was still running. For a web app, leave out --check and use the page."); return 2; }
    for (const held of new Set(healthy.held)) say(`\nHeld, and not compared: ${held}`);
    if (!healthy.emails.length) { say(`\nNot tested. Your app would have sent no email that I can read, even with everything working.${healthy.ended.code ? `\nIt stopped with: ${blame(healthy.ended)}` : ""}`); return 2; }
    say(`\nWhen all is well, it would send ${healthy.emails.length === 1 ? "this" : `${healthy.emails.length} emails, the first`}\n  To ${healthy.emails[0].to.join(", ")}\n  ${first(healthy.emails[0])}\n  Never delivered. It asks: ${calls.filter((id) => SERVICES[id]?.read).map((id) => SERVICES[id].name).join(", ") || "nobody who can be replaced"}`);
    if (!seen.watching) say("  Only what goes through Produck is watched in this program.");
    const rows = [];
    for (const service of new Set(calls.filter(canReplace).map((id) => id.split(":")[0]))) {
      const mine = SERVICES[calls.find((id) => id.startsWith(`${service}:`) && canReplace(id))];
      for (const fault of mine.lie ? ["lies", "down"] : ["down"]) {
        const broken = fault === "lies" ? { lies: [service] } : { down: [service] };
        const before = await once(broken), after = await once({ ...broken, protect: true });
        const [was, is] = [before, after].map((run) => sameDraft(healthy.emails, run.emails, changed(healthy.rates, run === after ? after.rates : run.rates.filter((x) => x.own))));
        const by = [...new Set(after.notes.flatMap((n) => n.stoodIn).map((x) => x.by))], kept = after.notes.flatMap((n) => n.held)[0];
        rows.push({ was: was.result, is: is.result });
        say(`\n${mine.name} ${fault === "lies" ? "says 200, with a wrong number" : "is down"}`);
        say(`  as it is    ${{ same: "THE SAME", wrong: "SENDS A WRONG ONE", missing: "SENDS NOTHING", extra: "SENDS TOO MANY" }[was.result]}  ${before.emails.length ? first(before.emails[0]) : blame(before.ended)}`);
        say(`  with Merit  ${{ same: "THE SAME", wrong: "A WRONG ONE", missing: "NOTHING SENT", extra: "TOO MANY" }[is.result]}  ${by.length ? `${by.join(", ")} stood in. ` : ""}${is.result === "same" ? first(after.emails[0]) : (kept ?? is.why)}`);
        if (is.result !== "same" && after.real.length) say(`              Not our doing: ${after.real[0]}`);
      }
    }
    if (!rows.length) { say("\nNot tested. None of the services it asks has a tested stand-in."); return 2; }
    const wrong = rows.filter((x) => ["wrong", "extra"].includes(x.was)).length, right = rows.filter((x) => x.is === "same").length;
    say(`\nAs it is, ${wrong} of ${rows.length} would have sent something wrong. With Merit, ${right} of ${rows.length} sent the right email. Nothing was delivered.`);
    if (right === rows.length) say(`\nTo keep it on: node merit.mjs run -- ${command.join(" ")}`);
    return right === rows.length ? 0 : 1;
  } finally { stage.wire.close(); }
}

/** The page of a rehearsal. It shows drafts as text, never as HTML, and talks to nobody but this file. */
const PAGE = String.raw`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Dress rehearsal</title><style>
:root{color-scheme:light dark;--back:light-dark(#fff,#0c0c0d);--card:light-dark(#f5f5f7,#1c1c1e);--ink:light-dark(#1d1d1f,#f5f5f7);--soft:light-dark(#6e6e73,#a1a1a6);--line:light-dark(#d9d9de,#3a3a3f);--red:light-dark(#c4180c,#ff6961);--green:light-dark(#1d7a34,#4cd964);--blue:#0071e3}
*{box-sizing:border-box;margin:0}body{background:var(--back);color:var(--ink);font:16px/1.5 system-ui,-apple-system,"Segoe UI",sans-serif;-webkit-font-smoothing:antialiased}
header{padding:1.6rem max(1.5rem,calc((100% - 67rem)/2)) 1.4rem;color:#fff;background:repeating-linear-gradient(90deg,#8f0f22 0 1.6rem,#a3142a 1.6rem 2.4rem,#7a0b1b 2.4rem 3.2rem);border-radius:0 0 1.5rem 1.5rem}
header h1{font-size:1.7rem;letter-spacing:-.02em}header p{max-width:52rem;opacity:.92}header code{background:rgb(0 0 0/.3);padding:.1rem .45rem;border-radius:.4rem;color:#fff}
main{max-width:70rem;margin:0 auto;padding:1.5rem;display:grid;grid-template-columns:minmax(16rem,21rem) 1fr;gap:1.75rem;align-items:start}
h2{font-size:1.05rem;margin-bottom:.6rem}.card{background:var(--card);border-radius:1.1rem;padding:1rem 1.1rem;margin-bottom:.8rem}.soft{color:var(--soft);font-size:.9rem}
.seg{display:flex;gap:.2rem;padding:.2rem;border-radius:.7rem;background:var(--line);margin-top:.6rem}.seg button{flex:1;padding:.45rem .3rem;border:0;border-radius:.55rem;background:none;color:inherit;font:inherit;font-size:.92rem;cursor:pointer}.seg button[aria-pressed=true]{background:var(--back);font-weight:600}.seg button[data-bad][aria-pressed=true]{color:var(--red)}
button:focus-visible{outline:3px solid var(--blue);outline-offset:1px}
.merit{display:flex;align-items:center;justify-content:space-between;gap:1rem;width:100%;border:2px solid var(--line);font:inherit;color:inherit;text-align:left;cursor:pointer}.merit[aria-pressed=true]{border-color:var(--green)}.merit b{display:block}.knob{flex:none;width:3.1rem;height:1.8rem;border-radius:1rem;background:var(--line);position:relative;transition:background .2s}.knob::after{content:"";position:absolute;inset:.2rem auto .2rem .2rem;width:1.4rem;border-radius:50%;background:#fff;transition:transform .2s}.merit[aria-pressed=true] .knob{background:var(--green)}.merit[aria-pressed=true] .knob::after{transform:translateX(1.3rem)}
.mails{display:grid;grid-template-columns:1fr 1fr;gap:1rem}.mail{position:relative;background:light-dark(#fff,#161617);border:1px solid var(--line);border-radius:1.1rem;padding:1.1rem 1.2rem 3.2rem;min-height:15rem;overflow:hidden}.mail h3{font-size:.85rem;font-weight:600;color:var(--soft)}.mail .to{font-size:.9rem;color:var(--soft);margin:.4rem 0;overflow-wrap:anywhere}.mail .subject{font-weight:600;margin-bottom:.5rem}.mail pre{font:inherit;white-space:pre-wrap;overflow-wrap:anywhere}.mail mark{background:color-mix(in srgb,var(--red) 22%,transparent);color:inherit;border-radius:.3rem;padding:0 .2rem;font-weight:700}
.mail[data-r=wrong],.mail[data-r=extra]{border:2px solid var(--red)}.mail[data-r=same]{border:2px solid var(--green)}.mail[data-r=same] mark{background:color-mix(in srgb,var(--green) 22%,transparent)}.stamp{position:absolute;right:1rem;bottom:.8rem;padding:.15rem .7rem;border:2px solid #b3162d;border-radius:.4rem;color:light-dark(#b3162d,#ff8591);font-weight:700;font-size:.85rem;letter-spacing:.04em;transform:rotate(-3deg)}
.verdict{font-size:1.25rem;font-weight:650;letter-spacing:-.01em;margin:0 0 .9rem;min-height:1.9rem}.verdict[data-r=wrong],.verdict[data-r=extra]{color:var(--red)}.verdict[data-r=same]{color:var(--green)}
ul{padding-left:1.1rem}li{margin:.25rem 0;overflow-wrap:anywhere}a{color:light-dark(#06c,#4da3ff)}.run{padding:.5rem 1.1rem;border:0;border-radius:1.2rem;background:var(--blue);color:#fff;font:inherit;font-weight:500;cursor:pointer}.run:disabled{opacity:.5}
@media(max-width:56rem){main{grid-template-columns:1fr;gap:1rem}}@media(max-width:40rem){.mails{grid-template-columns:1fr}#now{order:-1}.mail{min-height:0}header{padding-block:1.1rem 1rem}}@media(prefers-reduced-motion:reduce){*{transition:none!important}}
</style></head><body><header><h1>Dress rehearsal</h1><p>Your app is running: <code id="command"></code>. Make a service lie, or take it away, and read what your app would send. <b>No email is delivered.</b></p></header>
<main><div><button class="card merit" id="merit" aria-pressed="false"><span><b>With Merit</b><span class="soft">An understudy, and a second opinion on every rate</span></span><span class="knob"></span></button><h2>Your services</h2><div id="services"></div><div id="again"></div></div>
<div><p class="verdict" id="verdict" role="status"></p><div class="mails"><article class="mail" id="healthy"></article><article class="mail" id="now"></article></div><div id="more" style="margin-top:1.2rem"></div><p class="soft" id="watched" style="margin-top:1.2rem"></p></div></main>
<script>
const $=(id)=>document.getElementById(id),el=(tag,props={},...kids)=>{const e=Object.assign(document.createElement(tag),props);e.append(...kids);return e};
let shown="",sending=false;
const order=async(what)=>{sending=true;await fetch("/__merit/set",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(what)}).catch(()=>{});sending=false;await look()};
const words=(mail,other)=>{const cut=(s)=>s.split(/(\s+)/),a=cut(mail.text),b=other?cut(other.text):null,pre=el("pre");for(const[i,w]of a.entries())pre.append(b&&b.length===a.length&&b[i]!==w?el("mark",{textContent:w}):w);return pre};
const letter=(box,title,mail,other,empty,result)=>{box.dataset.r=result??"";box.replaceChildren(el("h3",{textContent:title}));if(!mail){box.append(el("p",{className:"soft",textContent:empty}));return}box.append(el("p",{className:"to",textContent:"To "+mail.to.join(", ")}),el("p",{className:"subject",textContent:mail.subject}),words(mail,other),el("span",{className:"stamp",textContent:"NOT SENT"}))};
$("merit").onclick=()=>order({merit:$("merit").getAttribute("aria-pressed")!=="true"});
async function look(){let s;try{s=await(await fetch("/__merit/state")).json()}catch{$("verdict").textContent="The rehearsal has ended. You can close this page.";return}
const text=JSON.stringify(s);if(text===shown)return;shown=text;
const at=document.activeElement?.dataset.at;$("command").textContent=s.command;$("merit").setAttribute("aria-pressed",s.merit);
$("services").replaceChildren(...(s.services.length?s.services.map((x)=>{const seg=el("div",{className:"seg"});seg.setAttribute("role","group");seg.setAttribute("aria-label",x.name);for(const[mode,label]of[["works","Works"],["down","Down"],...(x.canLie?[["lies","Lies"]]:[])]){const b=el("button",{textContent:label,onclick:()=>order({service:x.id,mode})});b.setAttribute("aria-pressed",x.mode===mode);b.dataset.at=x.id+mode;if(mode!=="works")b.dataset.bad="";seg.append(b)}return el("div",{className:"card"},el("b",{textContent:x.name}),el("div",{className:"soft",textContent:x.job+(x.covered?"":". Nobody can stand in for it yet")}),seg)}):[el("div",{className:"card soft",textContent:s.address?"None yet. Use your app, and they appear here.":"None yet."})]));
if(at)document.querySelector('[data-at="'+at+'"]')?.focus();
$("again").replaceChildren(...(s.finished?[el("button",{className:"run",textContent:s.busy?"Running…":"Run it again",disabled:s.busy,onclick:()=>order({again:true})})]:s.address?[el("p",{},"Your app: ",el("a",{href:s.address,target:"_blank",rel:"noreferrer",textContent:s.address}))]:[]));
$("watched").textContent=s.watching?"Watched: every Produck call, and what this Node program sends by itself. Not watched: databases and files.":"Watched: every Produck call. Not watched: anything else this program sends by itself, databases and files.";
$("verdict").textContent=s.busy?"Running your app…":s.verdict;$("verdict").dataset.r=s.busy?"":s.result;
letter($("healthy"),"When all is well",s.healthy,null,"Nothing yet. Let your app send an email while everything works.");
letter($("now"),s.condition,s.now,s.healthy,s.ended?"Your app sent nothing. It stopped with: "+s.ended:"Nothing sent.",s.calm?"":s.result);
const more=[];if(s.others)more.push(el("p",{className:"soft",textContent:s.others}));if(s.log.length)more.push(el("h2",{textContent:"What happened"}),el("ul",{},...s.log.map((l)=>el("li",{textContent:l}))));if(s.held.length)more.push(el("h2",{textContent:"Held as well"}),el("ul",{},...s.held.map((h)=>el("li",{textContent:h}))),el("p",{className:"soft",textContent:"We don't know how these answer, so your app got a plain “ok” or an error. If one only reads, start again with --allow and its address."}));$("more").replaceChildren(...more)}
look();setInterval(()=>{if(!sending)look()},700);
</script></body></html>`;
/** Runs an app with nothing leaving the building, and a page with a switch for each of its services. */
export async function rehearseLive(command, { port = 0, cwd, onReady = () => {}, ...options } = {}) {
  let healthy = null, child = null, stop = () => {}, busy = false, finished = false, again = false, ended = null, address = null;
  const services = new Map(), calm = () => !stage.state.down.length && !stage.state.lies.length;
  const words = () => { const { seen } = stage; return { emails: seen.emails, rates: seen.rates }; };
  const remember = () => { if (calm() && stage.seen.emails.length) healthy = { ...words() }; for (const n of stage.seen.notes) for (const id of n.calls) if (SERVICES[id]?.read) { const key = id.split(":")[0]; if (!services.has(key)) services.set(key, { id: key, name: SERVICES[id].name, job: JOB[SERVICES[id].kind], canLie: Boolean(SERVICES[id].lie), covered: canReplace(id) && (!SERVICES[id].paid || Boolean(options.paid)), mode: "works" }); } };
  const show = () => {
    remember();
    const { seen, state } = stage, now = seen.emails, still = calm(), web = !finished;
    // A web app sends one at a time, so the last one counts. A program that ends is judged as a whole.
    const [a, b] = web ? [healthy?.emails.slice(-1) ?? [], now.slice(-1)] : [healthy?.emails ?? [], now];
    const { result, why } = healthy && !still && (b.length || !web) ? sameDraft(a, b, changed(healthy.rates, state.protect ? seen.rates : seen.rates.filter((x) => x.own))) : { result: "", why: "" };
    const bad = [...services.values()].filter((x) => x.mode !== "works").map((x) => `${x.name} ${x.mode === "lies" ? "lies" : "is down"}`);
    const stood = [...new Set(seen.notes.flatMap((n) => n.stoodIn).map((x) => (x.why ? `${x.why}. ${x.by} stood in.` : `${x.by} stood in for ${x.for}.`)))];
    const verdict = !healthy ? (web ? "Use your app until it sends an email. It will show up here." : "Your app sent no email that we can read.") : still ? "Everything works. Now make something go wrong." : web && !b.length ? "Now use your app again." : { same: "The same email. This one is safe to send.", wrong: `Would you send this email? ${why.replace(/^./, (c) => c.toUpperCase())}.`, extra: `Too many emails: ${why}.`, missing: "Nobody would have got an email." }[result];
    return {
      command: command.join(" "), merit: state.protect, services: [...services.values()], address, busy, finished, watching: seen.watching, verdict, result, calm: still,
      healthy: (web ? healthy?.emails.at(-1) : healthy?.emails[0]) ?? null, now: (web ? now.at(-1) : now[0]) ?? null, condition: `${bad.join(" and ") || "Now"}${bad.length ? (state.protect ? ", with Merit" : ", as your app is") : ""}`,
      ended: ended?.code ? blame(ended) : null, others: now.length > 1 ? `${now.length} emails since the last switch. You see the ${web ? "last" : "first"}.` : "", held: [...new Set(seen.held)], log: [...stood, ...new Set(seen.notes.flatMap((n) => n.held))],
    };
  };
  const play = () => {
    if (busy) { again = true; return; }
    busy = true; ended = null; stage.clear();
    let out = "", err = "";
    ({ child, stop } = start(command, stage.env, cwd));
    const found = (d) => { address ??= /https?:\/\/(?:localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1?\]):\d+/.exec(String(d))?.[0].replace(/0\.0\.0\.0|\[::1?\]/, "localhost") ?? null; if (address) busy = false; };
    child.stdout.on("data", (d) => { out += d; found(d); }); child.stderr.on("data", (d) => { err += d; found(d); });
    // Not every server says where it listens. After a while, whatever still runs is one.
    const slow = setTimeout(() => { if (!finished) busy = false; }, 8000);
    child.on("close", (code) => { clearTimeout(slow); ended = { code, out, err }; busy = false; finished = true; address = null; if (again) { again = false; play(); } });
    child.on("error", (error) => { err += error.message; });
  };
  const stage = await rehearsal({ ...options, port, page: (request, path, told, response) => {
    const json = (status, body) => { response.writeHead(status, { "content-type": "application/json", "cache-control": "no-store" }); response.end(JSON.stringify(body)); };
    if (request.method === "GET" && path === "") { response.writeHead(200, { "content-type": "text/html; charset=utf-8", "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'", "x-content-type-options": "nosniff" }); return response.end(PAGE); }
    if (request.method === "GET" && path === "/__merit/state") return json(200, show());
    if (request.method !== "POST" || path !== "/__merit/set" || request.headers.origin !== stage.wire.url) return json(403, {});
    remember();
    const it = services.get(told.service), { state } = stage;
    if (it && ["works", "down", ...(it.canLie ? ["lies"] : [])].includes(told.mode)) it.mode = told.mode;
    if (typeof told.merit === "boolean") state.protect = told.merit;
    const having = (mode) => [...services.values()].filter((x) => x.mode === mode).map((x) => x.id);
    Object.assign(state, { down: having("down"), lies: having("lies") });
    if (finished) play(); else stage.clear();
    json(200, {});
  } });
  play();
  onReady(stage.wire.url);
  return { url: stage.wire.url, show, close: () => { stop(); stage.wire.close(); } };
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

const HELP = `node merit.mjs rehearse [--check] [--allow address] [--paid] [--port 8789] [--no-open] [--yes] -- <command>
node merit.mjs try [--all] [--as-is] [--paid] [--expect "words"] [--visit url] [--env NAME] [--yes] -- <command>
node merit.mjs run [--paid] [--unplug service] [--port 8788] [--env NAME] [-- <command>]

rehearse  Runs your app with nothing leaving the building, and opens a page with a switch for each of its services:
          works, down, or lies. You read the emails it would have sent.
      --check   without the page: every service down and every rate lying, and the emails compared
      --allow   an address that your app may POST to, because it only reads
try   Runs your command a few times, with each service it reads from down: as it is, and with an understudy.
      --all     every way a service can fail, not only "down"
      --as-is   only as it is, for an app that has its own backup
      --paid    let services stand in that cost credits, about half a credit a call
      --expect  words that a right answer has. Needed for searches and web pages
      --visit   for a web app: start it once, then open this address each time
run   Keeps an understudy ready while your app runs. --unplug exa takes one away, to see what happens.
--env   the setting from which your app reads Produck's address, if it isn't in JavaScript
Ends with 0 when everything went on, 1 when something broke, 2 when nothing was proven.`;

// A program without a file, as in `node -e`, is watched like any other.
if (process.env.MERIT_LOCAL && (!process.argv[1] || import.meta.url !== pathToFileURL(process.argv[1]).href)) {
  // Loaded before somebody's own program: its calls to Produck come to us.
  await watch(process.env.MERIT_LOCAL, process.env.MERIT_REHEARSE === "1", (process.env.MERIT_ALLOW ?? "").split(",").filter(Boolean));
} else if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const cut = process.argv.indexOf("--"), words = process.argv.slice(2, cut < 0 ? undefined : cut), command = cut < 0 ? [] : process.argv.slice(cut + 1);
  const has = (name) => words.includes(name), value = (name) => (has(name) ? words[words.indexOf(name) + 1] : undefined), many = (name) => words.flatMap((w, i) => (w === name && words[i + 1] ? words[i + 1].split(",") : []));
  if (words[0] === "try" && command.length) {
    say(`I will run “${command.join(" ")}” about ${has("--all") ? "15" : "3"} times for each service it reads from.\nI only see its calls to Produck, and I stop those that could send or change something.\nAnything it sends, pays or writes elsewhere will really happen again.`);
    let yes = has("--yes");
    if (!yes && process.stdin.isTTY) { const line = createInterface({ input: process.stdin, output: process.stdout }); yes = /^y(es)?$/i.test((await line.question("Go on? (yes) ")).trim()); line.close(); }
    if (!yes) { say("Not started. If it only reads, add --yes."); process.exit(2); }
    process.exit(await tryOn(command, { paid: has("--paid"), expect: value("--expect"), all: has("--all"), asIs: has("--as-is"), visit: value("--visit"), env: many("--env") }));
  } else if (words[0] === "rehearse" && command.length) {
    const node = /^(node|npm|npx|pnpm|yarn|tsx|next)(\.cmd|\.exe)?$/.test(command[0].split(/[\\/]/).pop());
    say(`Nothing that your app sends through Produck will be delivered${node ? ", nor what this Node program sends by itself.\nWhat it writes to a database or a file does happen." : ".\nThis isn't a Node program, so anything it sends by itself, and what it writes to a database or a file, does happen."}`);
    let yes = has("--yes") || (node && !has("--check"));
    if (!yes && process.stdin.isTTY) { const line = createInterface({ input: process.stdin, output: process.stdout }); yes = /^y(es)?$/i.test((await line.question("Go on? (yes) ")).trim()); line.close(); }
    if (!yes) { say("Not started. If that is fine, add --yes."); process.exit(2); }
    const options = { paid: has("--paid"), allow: many("--allow"), env: many("--env") };
    if (has("--check")) process.exit(await rehearseCheck(command, options));
    const live = await rehearseLive(command, { ...options, port: Number(value("--port") ?? 8789) });
    say(`\nThe rehearsal is on: ${live.url}\nPress Ctrl+C to end it.`);
    if (!has("--no-open")) { const [open, ...rest] = process.platform === "win32" ? ["cmd", "/c", "start", "", live.url] : process.platform === "darwin" ? ["open", live.url] : ["xdg-open", live.url]; spawn(open, rest, { stdio: "ignore" }).on("error", () => {}); }
    const end = () => { live.close(); setTimeout(() => process.exit(0), 300); };
    process.on("SIGINT", end); process.on("SIGTERM", end);
  } else if (words[0] === "run") await runWith(command, { paid: has("--paid"), port: Number(value("--port") ?? (command.length ? 0 : 8788)), unplug: many("--unplug"), env: many("--env") });
  else { say(HELP); process.exit(words[0] ? 1 : 0); }
}
