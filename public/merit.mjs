#!/usr/bin/env node
/**
 * Nothing goes out through Produck before you have read it. And your app keeps going when a service fails. One file, no dependencies, Node 22 or newer.
 *
 *   node merit.mjs agent                      lets your coding agent look things up, and asks you before it sends anything
 *   node merit.mjs try -- node app.mjs        breaks each service your app reads from, without and with an understudy
 *   node merit.mjs run -- npm start           keeps an understudy ready while your app runs
 *   node merit.mjs rehearse -- npm start      shows the emails it would send on a bad day, and delivers none
 *
 * It stands between your app or agent and Produck, on this computer only (127.0.0.1). It changes no file. It never prints
 * your key. `agent` remembers numbers from replies for 30 minutes, in memory. Nothing else of a reply or your code is kept. `try` blocks every Produck call that could send, pay or change something.
 * `run` passes those on once, untouched. Only the reads listed in SERVICES ever get a stand-in.
 *
 * From Merit, https://merit-theta-six.vercel.app
 */
import { spawn, spawnSync } from "node:child_process";
import { randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import { rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { homedir } from "node:os";
import { join } from "node:path";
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
    // A date of today, here or further east, asks for the same as no date. About another day, no stand-in can say anything.
    read: (r) => { const q = r.query ?? {}; return r.path_params?.base && r.path_params?.quote && Object.keys(q).every((k) => k === "date" && [0, 14].some((h) => new Date(Date.now() + h * 3_600_000).toISOString().startsWith(q.date) && q.date.length === 10)) ? { from: r.path_params.base, to: r.path_params.quote } : null; },
    whole: (b) => typeof b.rate === "number" && b.rate > 0,
    ask: ({ from, to }) => ({ route_id: "frankfurter:get:/rate/{base}/{quote}", path_params: { base: from, quote: to } }),
    take: (b) => (b.rate > 0 ? { rate: b.rate, date: b.date } : null),
    give: ({ rate, date }, { from, to }) => ({ date, base: from, quote: to, rate }),
    lie: (b) => ({ ...b, rate: Number((b.rate / 100).toPrecision(8)) }),
  },
  "coingecko:get:/simple/price": {
    name: "CoinGecko", kind: "rate",
    ask: ({ from, to }) => ({ route_id: "coingecko:get:/simple/price", query: { ids: "bitcoin", vs_currencies: `${from},${to}`.toLowerCase(), precision: "full", include_last_updated_at: "true" } }),
    take: (b, { from, to }) => { const c = b.bitcoin ?? {}, x = c[from.toLowerCase()], y = c[to.toLowerCase()]; return x > 0 && y > 0 && Date.now() / 1000 - c.last_updated_at < 3600 ? { rate: Number((y / x).toPrecision(6)), date: new Date(c.last_updated_at * 1000).toISOString().slice(0, 10), at: c.last_updated_at * 1000 } : null; },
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

/** What a read may ask for. Some reads can also press buttons or call an address, so a field that isn't in here makes it no read. */
const ASKS = "query q url urls ids limit count max_results numResults num_results type category categories topic days time_range start_date end_date country search_depth extract_depth chunks_per_source include_answer include_raw_content include_images include_image_descriptions include_favicon include_domains exclude_domains include_usage auto_parameters exact_match format formats timeout text highlights summary livecrawl livecrawlTimeout maxAgeHours subpages subpageTarget extras links imageLinks contents context includeDomains excludeDomains startPublishedDate endPublishedDate startCrawlDate endCrawlDate includeText excludeText useAutoprompt userLocation moderation additionalQueries excludeSourceDomain onlyMainContent includeTags excludeTags waitFor mobile location languages maxAge minAge parsers blockAds removeBase64Images storeInCache proxy fastMode skipTlsVerification scrapeOptions sources tbs ignoreInvalidURLs prompt schema outputSchema stream maxCharacters numSentences highlightsPerUrl includeHtmlTags includeSections excludeSections verbosity package version name ecosystem purl commit queries page_token objective search_queries mode systemPrompt system_prompt model summaryQuery perSentence fullPage quality viewport width height maxPages".split(" ");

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
  const notes = { calls: [], caught: 0, stoodIn: [], couldnt: [], outside: [], heard: [], blocked: null, outbox: [], held: [], rates: [], facts: [] };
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
    // The day on which it was seen, where the person is.
    if (me.kind === "rate" && answer.at) answer.date = new Date(answer.at + opt.zone * 60_000).toISOString().slice(0, 10);
    if (me.kind === "rate") notes.rates.push({ ...asked, rate: answer.rate, by: it.name, ...(why && { why }) });
    return { route_id: id, status: 200, headers: { "content-type": "application/json", "x-understudy": route }, body: me.give(answer, asked), body_truncated: false, validation_warnings: [], latency_ms: ms };
  };
  const hold = (id, why) => { notes.held.push(why); return { route_id: id, status: 503, headers: { "content-type": "application/json", "x-merit": "held" }, body: { error: `Merit held this rate. ${why}` }, body_truncated: false, validation_warnings: [], latency_ms: 0 }; };
  /** A rate needs a second opinion. An error is better than a number that nobody confirms. */
  const checked = async (id, me, asked, raw) => {
    const mine = me.take(raw.body, asked)?.rate, odd = impossible(mine, asked);
    const other = await instead(id, me, asked, Math.min(3000, opt.timeoutMs), true);
    const theirs = other?.answer.rate;
    let but;
    if (!other) { but = "No second service answered"; if (odd) return hold(id, `${me.name} says ${mine}, which can't be right, and nobody else could be asked.`); }
    else if (Math.abs(mine / theirs - 1) > 0.03) {
      const theirsOdd = impossible(theirs, asked);
      if (odd && !theirsOdd) return shaped(id, me, asked, other, `${me.name} said ${mine}, which can't be right`);
      if (odd || !theirsOdd) return hold(id, `${me.name} says ${mine} and ${other.it.name} says ${theirs}. Nobody knows which is right.`);
      but = `${other.it.name} said ${theirs}, which can't be right`;
    }
    else if (odd) return hold(id, `${me.name} says ${mine} and ${other.it.name} says ${theirs}, and that can't be right.`);
    // A rate of a day that hasn't come is no answer to "today's rate", and careful programs refuse it.
    if (raw.body.date > new Date(Date.now() + opt.zone * 60_000).toISOString().slice(0, 10)) {
      const early = `${me.name} dated its rate ${raw.body.date}, which isn't today`;
      if (other && !but) return shaped(id, me, asked, other, early);
      but = `${early}. ${but}`;
    }
    notes.rates.push({ ...asked, rate: mine, by: me.name, ...(but ? { but } : { agrees: other.it.name }) });
    return raw;
  };
  /** Rates that no second service was asked about: of another day, or a whole list. An impossible one is held back. */
  const alone = (r, raw, name) => {
    const b = raw.body, base = b?.base ?? r.query?.base ?? r.path_params?.base;
    const rows = (Array.isArray(b) ? b : b?.rates && typeof b.rates === "object" ? Object.entries(b.rates).map(([quote, rate]) => ({ quote, rate })) : [b]).slice(0, 400).map((x) => ({ from: x?.base ?? base, to: x?.quote ?? r.path_params?.quote, rate: x?.rate, date: x?.date ?? r.query?.date })).filter((x) => x.from && x.to && x.rate !== undefined);
    // Our table is of one day. It says nothing about a rate from years ago.
    const bad = rows.find((x) => !(typeof x.rate === "number" && x.rate > 0) || (!(Math.abs(Date.parse(x.date) - Date.now()) > 300 * 86_400_000) && impossible(x.rate, x)));
    if (bad) return hold(r.route_id, `${name} says ${bad.rate}, which can't be right for ${bad.from} to ${bad.to}, and nobody else was asked.`);
    notes.rates.push(...rows.slice(0, 200).map(({ from, to, rate }) => ({ from, to, rate, by: name, alone: true })));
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

  /** What services said, so that the person can see where a number in a message comes from. */
  const learn = (r, raw) => {
    if (!raw || raw.status >= 400) return;
    const b = raw.body, by = String(raw.headers?.["x-understudy"] ?? r.route_id).split(":")[0], keep = (path, value, near) => { if (notes.facts.length < 300 && Math.abs(value) >= 10) notes.facts.push({ by, path, value, ...(near && { near }) }); };
    const walk = (v, path) => {
      if (typeof v === "number") keep(path, v);
      else if (typeof v === "string") for (const m of v.slice(0, 200_000).matchAll(/\d[\d,]*(?:\.\d+)?/g)) keep(path, Number(m[0].replace(/,/g, "")), v.length > 40 ? v.slice(Math.max(0, m.index - 20), m.index + m[0].length + 20).replace(/\s+/g, " ").trim() : v);
      else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) walk(x, path ? `${path}.${k}` : k);
    };
    walk(b, "");
  };

  const call = async (given) => {
    // A copy, so that what we look at is what is sent.
    const r = opt.ask || opt.readsOnly || opt.rehearse ? JSON.parse(JSON.stringify(given ?? {})) : given, raw = await answer(r);
    if (opt.ask) learn(r, raw);
    return raw;
  };
  /** Does it only ask? Every GET, and the POSTs that we know, as long as we know each of their fields. */
  const asksOnly = (id, r) => {
    const plain = (v) => !v || typeof v !== "object" || (Array.isArray(v) ? v.every(plain) : Object.entries(v).every(([k, x]) => opt.asks.includes(k) && (/schema/i.test(k) || plain(x))));
    // What the person allowed for good covers the fields that were there, and no others.
    const within = (v, keys) => !v || typeof v !== "object" || (Array.isArray(v) ? v.every((x) => within(x, keys)) : Object.entries(v).every(([k, x]) => keys.includes(k) && within(x, keys)));
    return /^[^:]+:get:/.test(id) || (opt.also[id] && within({ ...r, route_id: undefined }, opt.also[id])) || (opt.reads.includes(id) && plain(r.body) && plain(r.query));
  };
  const answer = async (r) => {
    const id = String(r?.route_id), me = SERVICES[id], service = id.split(":")[0];
    notes.calls.push(id);
    // Decided before anything can leave. What isn't surely a read never reaches Produck's own call.
    if ((opt.ask || opt.rehearse || opt.readsOnly) && !asksOnly(id, r)) {
      if (opt.ask) { notes.outbox.push({ route: id, request: r }); throw new Error("Held by Merit: the person has to say yes first. Nothing was sent."); }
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
      if (opt.protect && raw.status < 400 && service === "frankfurter" && /[/]rates?\b/.test(id)) return alone(r, raw, "Frankfurter");
      // An app may have a stand-in of its own. Remember what that one said, for the comparison.
      if (me?.kind === "rate" && !me.read && opt.rehearse) { const pair = String(r.query?.vs_currencies ?? "").toUpperCase().split(","), coin = Object.values(raw.body ?? {})[0] ?? {}, rate = coin[pair[1]?.toLowerCase()] / coin[pair[0].toLowerCase()]; if (pair.length === 2 && rate > 0) notes.rates.push({ from: pair[0], to: pair[1], rate, own: true }); }
      return raw;
    }
    if (!faulted) notes.outside.push(`${id} ${why}`);
    // A service that is only slow may still answer. With nobody to stand in, go on listening: never make it worse.
    const asItIs = async () => { if (thrown && going) return going; if (thrown) throw thrown; return raw; };
    if (!opt.protect || !me?.read) return asItIs();
    /** A number that can't be a rate is worse than none. */
    const useless = me.kind === "rate" && raw && raw.status < 400 && raw.body?.rate !== undefined && !me.whole(raw.body) ? hold(id, `${me.name} says ${raw.body.rate}, which can't be right, and nobody else could be asked.`) : null;
    if (!asked && useless) return useless;
    if (!asked) { notes.couldnt.push(`${me.name} was asked with an option that no stand-in can match`); return asItIs(); }
    const other = await instead(id, me, asked, opt.timeoutMs);
    if (!other) return useless ?? asItIs();
    if (me.kind === "rate" && impossible(other.answer.rate, asked)) return hold(id, `${me.name} ${why}, and ${other.it.name} says ${other.answer.rate}, which can't be right.`);
    return shaped(id, me, asked, other);
  };
  try { return { __merit: notes, value: (await load({ ...real, search: (...x) => real.search(...x), getRoute: (...x) => real.getRoute(...x), call })()) ?? null }; }
  catch (error) { return { __merit: notes, error: String(error?.message ?? error) }; }
}

/** What one dollar was, on that day. Only to tell a possible rate from an impossible one. Written by scripts/catalogue.mjs. */
export const USUAL = /*usual*/{"date":"2026-12-31","rates":{"AED":3.67,"ALL":84,"AMD":357,"ARS":1630,"AUD":1.54,"AZN":1.7,"BAM":1.84,"BDT":125,"BHD":0.376,"BOB":11.8,"BRL":5.7,"CAD":1.44,"CHF":0.868,"CLP":1020,"CNY":6.66,"COP":3450,"CRC":448,"CZK":23.1,"DKK":7.05,"DOP":61.8,"DZD":141,"EGP":53.5,"ETB":162,"EUR":0.942,"FJD":2.33,"GBP":0.786,"GEL":2.58,"GHS":11.8,"GTQ":7.67,"HKD":7.85,"HNL":26.9,"HUF":343,"IDR":18500,"ILS":3.34,"INR":93.6,"ISK":127,"JMD":158,"JOD":0.709,"JPY":163,"KES":130,"KHR":4090,"KRW":1330,"KWD":0.312,"KZT":454,"LAK":22500,"LKR":334,"MAD":10.3,"MDL":18.8,"MKD":57.9,"MMK":2100,"MNT":3630,"MUR":46.7,"MVR":15.4,"MXN":20,"MYR":4.17,"NGN":1390,"NOK":10,"NPR":150,"NZD":1.87,"OMR":0.385,"PEN":3.5,"PGK":4.53,"PHP":64.3,"PKR":276,"PLN":4.19,"PYG":6260,"QAR":3.64,"RON":5.05,"RSD":111,"RUB":83.3,"RWF":1480,"SAR":3.75,"SEK":10.6,"SGD":1.3,"THB":34,"TND":3.14,"TRY":51.8,"TTD":6.78,"TWD":33.1,"TZS":2810,"UAH":45.3,"UGX":4340,"USD":1,"UYU":41.4,"UZS":12300,"VND":26000,"XAF":618,"XOF":618,"ZAR":17.9,"ZMW":22.6}}/*usual*/;
/** Where each number in a message comes from. Written by scripts/catalogue.mjs from sources.mjs. */
export const sources = /*sources*/function (message, { facts = [], rates = [], literals = [], now = Date.now() } = {}) {
  const SIGNS = { "₹": ["INR"], Rs: ["INR"], "Rs.": ["INR"], rupees: ["INR"], $: ["USD", "CAD", "AUD", "NZD", "SGD", "HKD", "MXN"], dollars: ["USD", "CAD", "AUD", "NZD", "SGD", "HKD"], "€": ["EUR"], euros: ["EUR"], "£": ["GBP"], pounds: ["GBP"], "¥": ["JPY", "CNY"], yen: ["JPY"], "₩": ["KRW"], "₺": ["TRY"], "₦": ["NGN"], "₫": ["VND"], "฿": ["THB"], "₽": ["RUB"], "zł": ["PLN"], "₱": ["PHP"], "₴": ["UAH"], "₪": ["ILS"] };
  const signs = Object.keys(SIGNS).map((s) => s.replace(/[$.]/g, "\\$&")).sort((a, b) => b.length - a.length).join("|");
  const before = new RegExp(`(${signs}|\\b[A-Z]{3})\\s?$`), after = new RegExp(`^\\s?(${signs}|[A-Z]{3}\\b)`);
  const fresh = (x) => now - x.at <= 30 * 60_000, known = { facts: facts.filter(fresh), rates: rates.filter(fresh).reverse() };
  const when = (at) => { const m = Math.round((now - at) / 60_000); return m < 1 ? "just now" : `${m} minute${m === 1 ? "" : "s"} earlier`; };
  const all = [...message.matchAll(/\d[\d,]*(?:\.\d+)?/g)].map((m) => {
    const text = m[0].replace(/,+$/, ""), end = m.index + text.length;
    const sign = before.exec(message.slice(Math.max(0, m.index - 5), m.index))?.[1], tail = sign ? null : after.exec(message.slice(end, end + 9))?.[1], money = SIGNS[sign ?? tail] ?? (/^[A-Z]{3}$/.test(sign ?? tail ?? "") && rates.some((r) => [r.from, r.to].includes(sign ?? tail)) ? [sign ?? tail] : /^(USD|EUR|INR|GBP|JPY|CNY|KRW|AUD|CAD|CHF|SGD|AED|BRL|ZAR|MXN)$/.test(sign ?? tail ?? "") ? [sign ?? tail] : null);
    return { text, at: [m.index, end], value: Number(text.replace(/,/g, "")), half: 0.5 * 10 ** -(text.split(".")[1]?.length ?? 0), digits: text.replace(/\D/g, "").replace(/^0+/, "").length, money, sign, tail };
  });
  const said = (r) => `${r.by} said ${r.rate}, ${when(r.at)}.${r.agrees ? ` ${r.agrees} agrees.` : ""}${r.why ?? r.but ? ` ${r.why ?? r.but}.` : ""}${r.alone ? " Nobody else was asked." : ""}`;
  return all.map((n) => {
    const is = (x) => Math.abs(x - n.value) <= n.half * 1.000001;
    const write = (x, to) => { const number = x.toLocaleString(to === "INR" ? "en-IN" : "en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }); return n.sign ? `${n.sign}${n.sign.length > 1 ? " " : ""}${number}` : `${number} ${n.tail}`; };
    const mine = n.money ? known.rates.filter((r) => n.money.includes(r.to)) : [], loose = [...new Set([...literals, ...all.filter((x) => x !== n).map((x) => x.value)])].filter((b) => b > 0 && b !== 1);
    // When the message names amounts in the rate's own money, only those count. When it names other money, this rate explains nothing. A number from somewhere in the code must not explain a price away.
    const basesOf = (r) => { const named = all.filter((x) => x !== n && x.money?.includes(r.from) && x.value !== 1).map((x) => x.value); return named.length ? named : all.some((x) => x !== n && x.money && !x.money.some((m) => n.money?.includes(m))) ? [] : loose; };
    const give = (kind, says) => ({ text: n.text, at: n.at, kind, says, money: Boolean(n.money) });
    if (n.digits >= 3) {
      for (const r of mine) for (const b of basesOf(r)) if (is(b * r.rate)) {
        const other = basesOf(r).find((x) => x !== b && [-3, -2, -1, 1, 2, 3].some((k) => Math.abs(x / b / 10 ** k - 1) < 1e-9));
        return other ? give("moved", `${b} × ${r.rate}. But your agent also wrote ${other}, and ${other} × ${r.rate} is ${write(other * r.rate, r.to)}.`) : give("sum", `${b} × ${r.rate}. ${said(r)}`);
      }
      for (const r of mine) if (is(r.rate)) return give("service", said(r));
      for (const r of mine) for (const b of basesOf(r)) if (!Number.isInteger(Math.log10(b))) for (const k of [-3, -2, -1, 1, 2, 3]) if (is(b * r.rate * 10 ** k)) return give("moved", `Not ${b} × ${r.rate}. That is ${write(b * r.rate, r.to)}. The decimal point moved.`);
    }
    const fact = n.digits >= 2 ? (known.facts.find((f) => f.value === n.value) ?? known.facts.find((f) => is(f.value))) : null;
    if (fact) return give("service", `${fact.by}, ${fact.near ? `in “${fact.near}”` : fact.path}, ${when(fact.at)}.${n.digits < 4 ? " Short numbers match easily, so look twice." : ""}`);
    // Only when the message itself names one amount in the other money is it clear what should have been multiplied.
    const r = mine[0], from = r ? all.filter((x) => x !== n && x.money?.includes(r.from)) : [], hint = from.length === 1 ? ` ${from[0].value} × ${r.rate} would be ${write(from[0].value * r.rate, r.to)}.` : "";
    return literals.includes(n.value) ? give("agent", `Your agent wrote this. Merit saw no service say it.${hint}`) : give("none", `No source found.${hint}`);
  });
}/*sources*/;
/** What can be checked in a message, and what may be said about it. Written by scripts/catalogue.mjs from claims.mjs. */
const { claims, blanks, holes, namesOf, osvRecords, fixFor, aboutPackage, aboutProject } = /*claims*/(() => {
  /** Words that stand before a version without being a package. */
  const NO = new Set("above affected below current fixed installed last latest least minimum new newer newest old older patched previous recent released stable supported unreleased upcoming vulnerable a an and at after android before bun by build chapter chrome debian deno docker edge figure firefox from go golang in ios ip is it java macos mysql net node nodejs node.js npm of on or pip php pnpm postgres postgresql python redis release ruby rust safari section step than the to ubuntu until up update upgrade use using v ver version versions was windows with yarn".split(" "));
  const HINTS = { npm: /\bnpm\b|\byarn\b|\bpnpm\b|package\.json|node_modules/i, PyPI: /\bPyPI\b|\bpip3? install\b|requirements\.txt|pyproject\.toml/i, "crates.io": /crates\.io|\bcargo (add|install)\b|Cargo\.toml/i, RubyGems: /\brubygems\b|\bgem install\b|\bGemfile\b/i, Go: /\bgo get\b|\bgo\.mod\b/i };
  const claims = (message) => {
    const one = (text) => { const named = Object.keys(HINTS).filter((k) => HINTS[k].test(text)); return named.length === 1 ? named[0] : null; };
    // Its own line counts. For a line of a list, also the line above the list. Its neighbours in the list may be about something else.
    const lines = message.split("\n"), near = (m) => {
      let i = message.slice(0, m.index).split("\n").length - 1, list = /^\s*(?:[-*•]|\d+[.)])\s/.test(lines[i]), found = one(lines[i]);
      while (!found && list && i > 0) { i--; if (/\S/.test(lines[i])) { list = /^\s*(?:[-*•]|\d+[.)])\s/.test(lines[i]); if (!list) found = one(lines[i]); } }
      return found;
    }, packages = [], projects = [];
    const keep = (m, name, version, ecosystem, loose) => { const day = /^0\d|\.0\d|^\d{1,2}\.\d{1,2}\.(19|20)\d\d$/.test(version); if (!(loose && (day || NO.has(name.toLowerCase()))) && !packages.some((p) => p.name.toLowerCase() === name.toLowerCase() && p.version === version && (p.ecosystem === ecosystem || loose))) packages.push({ name, version, ecosystem, at: [m.index, m.index + m[0].length], ...(loose && { loose }) }); };
    for (const m of message.matchAll(/(?<![\w.@/-])((?:[\w-]+\.)+[a-z]{2,}(?:\/[\w.-]+)+)@v(\d+\.\d+\.\d+)(?![\w-]|\.\w)/g)) keep(m, m[1], m[2], "Go");
    for (const m of message.matchAll(/(?<![\w.@/-])(@[\w.-]+\/[\w.-]+|[A-Za-z][\w.-]*)@v?(\d+\.\d+(?:\.\d+)?(?:-[A-Za-z]\w*(?:\.\w+)*)?)(?![\w-]|\.\w)/g)) keep(m, m[1], m[2], m[1].startsWith("@") ? "npm" : near(m));
    for (const m of message.matchAll(/(?<![\w.@/-])([A-Za-z][\w.-]*)(?:\[[\w, -]*\])?\s?==\s?(\d+(?:\.\d+)+)(?![\w-]|\.\w)/g)) if (!NO.has(m[1].toLowerCase()) && (!/\s/.test(m[0]) || near(m) === "PyPI")) keep(m, m[1], m[2], "PyPI");
    for (const m of message.matchAll(/"(@?[a-z][\w./-]*)"\s*:\s*"(\d+\.\d+\.\d+)"/g)) if (!["version", "node", "npm", "pnpm", "yarn"].includes(m[1])) keep(m, m[1], m[2], m[1].startsWith("@") ? "npm" : near(m) ?? "npm");
    for (const m of message.matchAll(/(?<![\w.@/-])([A-Za-z][\w.-]*)\s+from\s+v?\d+(?:\.\d+)+\s+to\s+v?(\d+\.\d+\.\d+)(?![\w-]|\.\w)/g)) keep(m, m[1], m[2], near(m), true);
    for (const m of message.matchAll(/(?<![\w.@/-])([A-Za-z][\w.-]*)\s+v?(\d+\.\d+\.\d+)(?![\w-]|\.\w)/g)) keep(m, m[1], m[2], near(m), true);
    for (const m of message.matchAll(/(?<![\w.-])(?:www\.)?github\.com\/([A-Za-z\d][A-Za-z\d-]*)\/([\w.-]+)/gi)) {
      const owner = m[1], repo = m[2].replace(/\.+$/, "").replace(/\.git$/, "");
      if (repo && !["about", "apps", "collections", "enterprise", "features", "login", "marketplace", "orgs", "search", "settings", "sponsors", "topics", "users"].includes(owner.toLowerCase()) && !projects.some((p) => `${p.owner}/${p.repo}`.toLowerCase() === `${owner}/${repo}`.toLowerCase())) projects.push({ owner, repo, at: [m.index, m.index + m[0].length] });
    }
    // The same version written in two ways, such as django@5.2.8 and django==5.2.8: one of them says where it is from.
    packages.sort((a, b) => a.at[0] - b.at[0]);
    for (const p of packages.filter((p) => !p.ecosystem)) { const same = packages.filter((q) => q.ecosystem && q.version === p.version && q.name.toLowerCase() === p.name.toLowerCase()); if (same.length === 1) { p.ecosystem = same[0].ecosystem; packages.splice(packages.indexOf(same[0].at[0] > p.at[0] ? same[0] : p), 1); } }
    return { packages, projects };
  };

  /** Places that a template or an agent left open. */
  const blanks = (message) => [...message.matchAll(/\[(?:your|my|insert|add|enter|recipient|customer|client|company|sender|name|date|link|phone|title)\b[^\]\n]{0,40}\](?!\()|\{\{[^{}\n]{1,40}\}\}|<(?:your|insert|enter)\b[^<>\n]{0,40}>|(?<=\b(?:hi|hello|dear)\s)(?:undefined|null|NaN)\b|[₹$€£]\s?(?:undefined|null|NaN)\b/gi)].map((m) => ({ text: m[0], at: [m.index, m.index + m[0].length] }));

  /** One hole often has several records, one per database. Those that share a name are the same hole. */
  const holes = (records) => {
    const groups = [], RANK = ["LOW", "MODERATE", "HIGH", "CRITICAL"];
    for (const r of records) {
      if (r.withdrawn) continue;
      const names = new Set([r.id, ...(r.aliases ?? [])]), rank = RANK.indexOf(String(r.database_specific?.severity ?? "").toUpperCase().replace("MEDIUM", "MODERATE")), same = groups.filter((g) => [...names].some((n) => g.names.has(n)));
      const one = { names, rank };
      for (const g of same) { for (const n of g.names) names.add(n); one.rank = Math.max(one.rank, g.rank); groups.splice(groups.indexOf(g), 1); }
      groups.push(one);
    }
    const unrated = groups.filter((g) => g.rank < 0).length;
    return { count: groups.length, worst: RANK[Math.max(-1, ...groups.map((g) => g.rank))] ?? null, ...(unrated && { unrated }) };
  };
  const parts = (v) => String(v).split(/[-+]/)[0].split(".").map((x) => parseInt(x, 10) || 0);
  const compare = (a, b) => { const [x, y] = [parts(a), parts(b)]; for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) - (y[i] ?? 0); return 0; };
  /** People write "Next.js" and "React". The packages are called next and react. */
  const namesOf = (p, ecosystem) => (ecosystem !== "npm" || !p.loose ? [p.name] : [...new Set([p.name.toLowerCase(), p.name.toLowerCase().replace(/\.js$/, "")])]);
  /** The records in a reply, or null when it is no answer: a failure, an excuse with status 200, or something else. */
  const osvRecords = (reply) => {
    const b = reply?.body;
    if (reply?.status !== 200 || !b || typeof b !== "object" || Array.isArray(b) || (b.vulns === undefined ? Object.keys(b).some((k) => b[k] !== undefined) : !Array.isArray(b.vulns))) return null;
    return { records: b.vulns ?? [], more: Boolean(b.next_page_token) };
  };
  const plain = (name) => String(name).toLowerCase().replace(/[-_.]+/g, "-");
  /** The lowest version of the same main line that is above every fix named here. Only a candidate: some records name no fix, so OSV has to be asked about it too. */
  const fixFor = (version, records, own) => {
    let best = null;
    for (const r of records) {
      if (r.withdrawn) continue;
      for (const { events = [], type } of (r.affected ?? []).filter((a) => !own || (plain(a.package?.name) === plain(own.name) && String(a.package?.ecosystem).split(":")[0] === own.ecosystem)).flatMap((a) => a.ranges ?? [])) {
        if (type === "GIT") continue;
        // One range can open and close several times. What counts is the last opening before this version, and the first fix after it.
        const all = (key) => events.map((e) => e[key]).filter((v) => v !== undefined).sort(compare), before = (key) => all(key).filter((v) => compare(v, version) <= 0).pop();
        const from = before("introduced"), closed = before("fixed"), last = all("last_affected").filter((v) => compare(v, version) < 0).pop(), to = all("fixed").find((v) => compare(v, version) > 0);
        if (from === undefined || (closed && compare(closed, from) >= 0) || (last && compare(last, from) >= 0)) continue;
        // A test release is nothing to recommend.
        if (!to || !/^\d+(\.\d+)*$/.test(to) || parts(to)[0] !== parts(version)[0]) continue;
        if (!best || compare(to, best) > 0) best = to;
      }
    }
    return best;
  };

  /** `found` is one answer for each ecosystem that was asked, or null when OSV gave none. */
  const aboutPackage = (p, found) => {
    const name = `${p.name} ${p.version}`;
    if (!found) return { text: `OSV couldn't be asked about ${name}.`, level: "unknown" };
    const RANK = ["LOW", "MODERATE", "HIGH", "CRITICAL"], [hit, ...rest] = found.map((f) => ({ ...f, ...holes(f.records) })).sort((a, b) => Boolean(b.count) - Boolean(a.count) || RANK.indexOf(b.worst) - RANK.indexOf(a.worst) || b.count - a.count), also = rest.find((f) => f.count && f.ecosystem !== hit.ecosystem);
    const many = (n, what = "known hole") => `${n} ${what}${n > 1 ? "s" : ""}`, on = p.ecosystem ? "" : ` on ${hit?.ecosystem}`, END = "The list goes on, and we read only its first page.";
    if (!hit?.count) return found.some((f) => f.more) ? { text: `OSV's list for ${name} goes on, and we read only its first page. That one names no hole.`, level: "unknown" } : { text: `OSV lists no hole in ${name} on ${[...new Set(found.map((f) => f.ecosystem))].join(" or ")}. A wrong name looks the same.`, level: "note" };
    const worst = hit.worst?.toLowerCase(), serious = ["HIGH", "CRITICAL"].includes(hit.worst), extra = also ? ` It also lists ${also.more ? "at least " : ""}${also.count} on ${also.ecosystem}.` : "";
    if (hit.more) return { text: `OSV lists at least ${many(hit.count)} in ${name}${on}${serious ? `, among them a ${worst} one` : ""}. ${END}${extra}`, level: serious ? "bad" : "unknown" };
    // One without a rating may be worse than all the others, unless there is a critical one already.
    const open = hit.worst === "CRITICAL" ? 0 : hit.unrated ?? 0, rated = !worst ? ", without a rating" : hit.count === 1 ? `, rated ${worst}` : open ? `, the worst rated one ${worst}, ${open} without a rating` : `, the worst one ${worst}`;
    return { text: `OSV lists ${many(hit.count)} in ${name}${on}${rated}.${hit.fix && hit.fix.count === 0 ? ` It lists none in ${hit.fix.version}.` : ""}${extra}`, level: serious ? "bad" : open ? "unknown" : "note" };
  };
  const aboutProject = (p, repo, release) => {
    const name = `${p.owner}/${p.repo}`;
    if (repo?.status === 404) return { text: `GitHub doesn't show ${name}: it is private, renamed or not there.`, level: "bad" };
    if (repo?.status !== 200 || typeof repo.body?.archived !== "boolean") return { text: `GitHub couldn't be asked about ${name}.`, level: "unknown" };
    if (repo.body?.archived) return { text: `GitHub: ${name} is archived. Nobody looks after it any more.`, level: "bad" };
    const tag = release?.status === 200 && release.body?.tag_name, day = tag && new Date(release.body.published_at ?? NaN);
    return { text: `GitHub: ${name} is there.${tag ? ` Its newest release is ${tag}${Number.isNaN(day.getTime()) ? "" : `, of ${day.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" })}`}.` : ""}`, level: "note" };
  };
  return { claims, blanks, holes, namesOf, osvRecords, fixFor, aboutPackage, aboutProject };
})()/*claims*/;
const text = (value) => (typeof value === "function" ? String(value) : value && typeof value === "object" ? `{${Object.entries(value).map(([k, v]) => `${JSON.stringify(k)}:${text(v)}`).join(",")}}` : JSON.stringify(value));
const LONGEST = 32_000;
/** The app's code with our call around Produck's. Null when it can't be done safely: then it goes on untouched. */
export function wrap(code, { down = [], fault = "down", protect = true, paid = false, unproven = false, readsOnly = false, rehearse = false, ask = false, also = {}, lies = [], timeoutMs = 6000, heard = {} } = {}) {
  const own = String(code).trim().replace(/;+$/, "");
  // It has to be one whole expression: in round brackets and in square ones, so that it can't close ours.
  try { new Function(`return (${own}\n);`); new Function(`return [${own}\n];`); } catch { return null; }
  // While asking, only what can really stand in goes along. It leaves more room for the agent's own code.
  const services = ask && !paid ? Object.fromEntries(Object.entries(SERVICES).filter(([, it]) => !it.paid)) : SERVICES, slim = (code) => code.replace(/\r\n/g, "\n").replace(/^[ \t]+/gm, "").replace(/^(\/\/.*|\/\*\*.*\*\/)\n/gm, "");
  const strict = ask || rehearse || readsOnly;
  const all = (kept) => `async () => (${slim(String(inside))})(produck, (produck) => (${own}\n), ${slim(text(services))}, ${JSON.stringify({ down, fault, protect, paid, unproven, readsOnly, rehearse, ask, lies, timeoutMs, zone: -new Date().getTimezoneOffset(), reads: strict ? READS : [], also, asks: strict ? ASKS : [], usual: USUAL.rates, heard: kept })})`;
  const full = all(heard);
  if (full.length <= LONGEST) return full;
  const short = all({});
  return short.length <= LONGEST ? short : null;
}

/** Takes our notes out of a reply again, so that the app sees exactly what Produck would have sent. */
function unwrap(body, onNotes, change = () => {}) {
  const { message, put } = answerIn(body);
  const run = message.result?.structuredContent ?? message;
  if (!run?.result?.__merit) return body;
  const { __merit: notes, value = null, error = null } = run.result;
  onNotes(notes);
  run.result = value; run.error = error;
  change(notes, run);
  if (message.result?.structuredContent) {
    message.result.content = [{ type: "text", text: JSON.stringify(run) }];
    if (run.error || run.result?.status >= 400) message.result.isError = true; else delete message.result.isError;
    if (notes.stoodIn.length) message.result._meta = { ...message.result._meta, "merit/understudy": notes.stoodIn.map(({ for: a, by }) => `${by} for ${a}`) };
  }
  return put(message);
}
/** The answer in a reply, and a way to put it back. In a stream, news about the progress may come before it. */
function answerIn(body) {
  if (/^\s*\{/.test(body)) return { message: JSON.parse(body), put: JSON.stringify };
  const lines = body.split("\n");
  for (const [at, line] of lines.entries()) if (line.startsWith("data:")) {
    let message = null;
    try { message = JSON.parse(line.slice(5)); } catch {}
    if (message && ("result" in message || "error" in message)) return { message, put: (m) => { lines[at] = `data: ${JSON.stringify(m)}`; return lines.join("\n"); } };
  }
  throw new Error("no answer in this reply");
}

/** Is this a request that can't send anything, or one whose code we can look into? Everything else is stopped during a try. */
function known(method, path, message) {
  if (method === "GET") return true;
  if (method !== "POST" || !message || typeof message !== "object" || Array.isArray(message)) return false;
  if (path === "/mcp") {
    if (["initialize", "ping", "tools/list", "server/discover", "resources/list", "resources/templates/list", "prompts/list", "logging/setLevel"].includes(message.method) || String(message.method).startsWith("notifications/")) return true;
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
      let body = Buffer.concat(parts).toString(), wrapped = false, own = "", asks = "";
      const path = request.url.split("?")[0].replace(/\/$/, ""), strict = state.readsOnly || state.rehearse || state.ask;
      const refuse = (status, why) => {
        // To an agent, in the form that it reads. "Bad Request" makes some of them give up on all tools.
        if (state.ask && status === 400 && path === "/mcp") { let m = null; try { m = JSON.parse(body); } catch {} if (m?.jsonrpc && m.id !== undefined) { response.writeHead(200, { "content-type": "application/json" }); return response.end(JSON.stringify({ jsonrpc: "2.0", id: m.id, ...(m.method === "tools/call" ? { result: { content: [{ type: "text", text: `merit.mjs: ${why}` }], isError: true } } : { error: { code: -32601, message: `merit.mjs: ${why}` } }) })); } }
        response.writeHead(status, { "content-type": "application/json" }); response.end(JSON.stringify({ error: `merit.mjs: ${why}` }));
      };
      if (!/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(request.headers.host ?? "")) return refuse(403, "only this computer may use this address");
      // With our key on every request, a website in the browser must not be able to use this address.
      if (state.ask && !path.startsWith("/__merit") && path !== "" && (request.headers.origin || request.headers["sec-fetch-site"])) return refuse(403, "a website may not use this address");
      if (path.startsWith("/__merit") || (path === "" && state.local)) return state.local ? void state.local(request, path, body, response) : refuse(404, "nothing here");
      if (strict) {
        let message = null;
        try { message = JSON.parse(body); } catch {}
        if (state.ask && path === "/mcp" && message?.method === "tools/call" && message.params?.name === "merit_decision") return void state.decision(message, response);
        // An agent ends its session with DELETE. And a search can't change anything, so Produck may judge a wrong one.
        const fine = state.ask && path === "/mcp" && (request.method === "DELETE" || (message?.method === "tools/call" && message.params?.name === "search"));
        if (state.ask && message?.method === "tools/call" && message.params?.name === "execute" && typeof message.params.arguments?.code !== "string") return refuse(400, "execute needs a text called code: one async arrow function. Nothing was run.");
        if (!known(request.method, path, message) && !fine) { state.stopped = `${request.method} ${request.url.split("?")[0]}`; return refuse(400, `this request can't be read, so it isn't sent${state.ask ? "" : " during a try or a rehearsal"}`); }
      }
      try {
        const message = JSON.parse(body);
        const holder = message.method === "tools/call" && message.params?.name === "execute" ? message.params.arguments : /\/execute\/?$/.test(request.url.split("?")[0]) ? message : null;
        asks = message.method;
        const code = holder && typeof holder.code === "string" ? wrap((own = holder.code), state) : null;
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
      if (strict && !wrapped && request.method === "POST" && /"name"\s*:\s*"execute"|\/execute/.test(body + request.url)) { state.stopped = "code that is too long, or that can't be read"; return refuse(400, `this code can't be read, or is too long with Merit around it, so it wasn't run${state.ask ? ". Nothing was sent. Make it one async arrow function, or split it" : ""}`); }
      const headers = Object.fromEntries(Object.entries(request.headers).filter(([k]) => !["host", "connection", "content-length", "accept-encoding", "transfer-encoding", "keep-alive", ...(state.key ? ["authorization", "cookie"] : [])].includes(k)));
      if (state.key) headers.authorization = `Bearer ${state.key}`;
      let reply, sent;
      // Once, and never again: if it gets lost, nobody knows what already happened.
      try { reply = await fetch(upstream + request.url, { method: request.method, headers, redirect: "manual", ...(!["GET", "HEAD"].includes(request.method) && { body }) }); sent = await reply.text(); }
      catch { state.onTrouble?.("Produck couldn't be reached"); return refuse(502, "Produck couldn't be reached"); }
      if (reply.status >= 500) state.onTrouble?.(`Produck answered ${reply.status}`);
      if (wrapped && reply.ok) try { sent = unwrap(sent, (notes) => { for (const [key, heard] of notes.heard) if (state.keepHeard) (state.heard ??= {})[key] = heard; onNotes(notes); }, (notes, run) => state.onHeld?.(notes, run, own)); } catch {}
      if (state.tools && asks === "tools/list" && reply.ok) try { const { message, put } = answerIn(sent); state.tools(message.result.tools); sent = put(message); } catch {}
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
  const words = b.text ?? plain(String(b.html ?? ""));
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

const POLICY = "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'";
const STYLE = String.raw`:root{color-scheme:light dark;--back:light-dark(#fff,#0c0c0d);--card:light-dark(#f5f5f7,#1c1c1e);--ink:light-dark(#1d1d1f,#f5f5f7);--soft:light-dark(#6e6e73,#a1a1a6);--line:light-dark(#d9d9de,#3a3a3f);--red:light-dark(#c4180c,#ff6961);--green:light-dark(#1d7a34,#4cd964);--blue:#0071e3}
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
`;
const ASK_PAGE = String.raw`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Ask first</title><style>
${STYLE}
main{display:block;max-width:46rem}header{padding-inline:max(1.5rem,calc((100% - 43rem)/2))}
.held{position:relative;background:light-dark(#fff,#161617);border:2px solid var(--line);border-radius:1.25rem;padding:1.25rem 1.4rem;margin-bottom:1.2rem;box-shadow:0 .5rem 1.8rem rgb(0 0 0/.06)}.held h2{font-size:1.25rem;letter-spacing:-.01em;margin:.15rem 0 .5rem;overflow-wrap:anywhere}.held pre{font:inherit;font-size:1.06rem;white-space:pre-wrap;overflow-wrap:anywhere;max-height:26rem;overflow:auto;margin:.6rem 0}
.held mark{all:unset;border-radius:.35rem;padding:0 .2rem;font-weight:650;background:color-mix(in srgb,var(--soft) 16%,transparent);border-bottom:2px solid var(--soft)}.held mark[data-k=moved],li[data-k=moved] b,.again{color:var(--red)}.held mark[data-k=moved]{background:color-mix(in srgb,var(--red) 18%,transparent);border-color:var(--red)}.held mark[data-k=agent],.held mark[data-k=none]{background:color-mix(in srgb,var(--amber) 18%,transparent);border-color:var(--amber)}li[data-k=agent] b,li[data-k=none] b{color:var(--amber)}
:root{--amber:light-dark(#8f5200,#ffb340)}.from{list-style:none;padding:.7rem .9rem;border-radius:.9rem;background:var(--card);font-size:.95rem}.from li{margin:.2rem 0}dl{display:grid;grid-template-columns:auto 1fr;gap:.15rem .9rem;font-size:.9rem;margin:.6rem 0}dt{color:var(--soft);overflow-wrap:anywhere}dd{margin:0;overflow-wrap:anywhere;white-space:pre-wrap;max-height:12rem;overflow:auto}
.ask{display:flex;flex-wrap:wrap;gap:.6rem;align-items:center;margin-top:1rem}.ask button{min-height:2.75rem;padding:0 1.3rem;border:0;border-radius:1.4rem;font:inherit;font-weight:600;cursor:pointer}.ask .no{background:var(--card);color:var(--ink);border:1px solid var(--line)}.ask .yes{background:var(--blue);color:#fff}.ask input{flex:1;min-width:11rem;min-height:2.75rem;padding:0 1rem;border:1px solid var(--line);border-radius:1.4rem;background:transparent;color:inherit;font:inherit}.ask button:disabled{opacity:.5}
.again{font-weight:600}details{margin-top:.7rem;font-size:.9rem}summary{cursor:pointer;color:light-dark(#06c,#4da3ff)}details pre{font:13px/1.5 ui-monospace,Consolas,monospace!important;background:var(--card);padding:.8rem;border-radius:.7rem}.done{display:flex;gap:.8rem;align-items:baseline;padding:.6rem 0;border-top:1px solid var(--line);overflow-wrap:anywhere}.done b{flex:none;min-width:5.2rem}.done[data-s=sent] b{color:var(--green)}.done[data-s=unknown] b,.done[data-s=failed] b{color:var(--red)}
@media(max-width:30rem){dl{grid-template-columns:1fr}dd{margin-bottom:.4rem}.held{padding:1rem 1.1rem}}
</style></head><body><header><h1>Ask first</h1><p>Your agent can look things up. <b>It can’t send without you.</b></p></header>
<main><div id="waiting" role="region" aria-live="polite"></div><div id="done"></div><p class="soft" style="margin-top:1.5rem">Merit holds what goes through Produck. It doesn’t see what your agent does in another way, such as from its own terminal.</p></main>
<script>
const $=(id)=>document.getElementById(id),el=(tag,props={},...kids)=>{const{data,...rest}=props,e=Object.assign(document.createElement(tag),rest);Object.assign(e.dataset,data);e.append(...kids.filter((k)=>k!=null&&k!==""));return e};
let secret="";const learn=()=>{const given=location.hash.slice(1);try{if(given){secret=given;history.replaceState(null,"","/");sessionStorage.setItem("merit",given)}else secret=sessionStorage.getItem("merit")??""}catch{}};learn();
// Merit was started again, and this page was still open.
addEventListener("hashchange",()=>{learn();draw(true)});
let shown="";const typed={},busy=new Set();
const marked=(text,numbers,named)=>{const pre=[];let at=0;for(const n of [...numbers.filter(matter),...named.map((m)=>({at:m.at,kind:m.bad?"moved":"service",says:"",text:text.slice(...m.at)}))].sort((a,b)=>a.at[0]-b.at[0]))if(n.at[0]>=at){pre.push(text.slice(at,n.at[0]),el("mark",{data:{k:n.kind},title:n.says,textContent:n.text}));at=n.at[1]}pre.push(text.slice(at));return pre};
// Money and long numbers matter. A "2" or a year without a source is only noise, so it stays in the text and not in the list.
const matter=(n)=>n.money||n.kind==="sum"||n.kind==="moved"||(n.text.replace(/\D/g,"").length>=4&&!/^(19|20)\d\d$/.test(n.text));
const decide=async(it,yes,always)=>{busy.add(it.id);await draw(true);await fetch("/__merit/decide",{method:"POST",headers:{"content-type":"application/json","x-merit":secret},body:JSON.stringify({id:it.id,yes,why:typed[it.id],always})}).catch(()=>{});busy.delete(it.id);await draw(true)};
const card=(it)=>{const numbers=[...it.inSubject,...it.numbers].filter(matter).sort((a,b)=>RANK.indexOf(a.kind)-RANK.indexOf(b.kind)),wary=it.again||it.links.some((l)=>l.odd)||numbers.some((n)=>n.kind==="moved")||it.receipts.some((x)=>x.level==="bad")||/^Deletes/.test(it.what),off=busy.has(it.id)||it.status==="sending",why=el("input",{placeholder:"No, because…",value:typed[it.id]??"",maxLength:500,id:"why-"+it.id,oninput:(e)=>{typed[it.id]=e.target.value}});why.setAttribute("aria-label","Why not");
return el("article",{className:"held",id:it.id},el("p",{className:"soft",textContent:it.mail?it.who:it.service+" · "+it.what}),it.subject?el("h2",{},...marked(it.subject,it.inSubject,it.namedInSubject)):null,it.again?el("p",{className:"again",textContent:it.again}):null,it.text?el("pre",{},...marked(it.text,it.numbers,it.named)):null,
numbers.length?el("ul",{className:"from"},...numbers.map((n)=>el("li",{data:{k:n.kind}},el("b",{textContent:n.text}),"  "+n.says))):null,
it.checking||it.receipts.length?el("ul",{className:"from"},...it.receipts.map((x)=>el("li",{data:{k:x.level==="bad"?"moved":x.level==="unknown"?"none":"service"}},el("b",{textContent:x.level==="bad"?"Look: ":""}),x.text)),it.checking?el("li",{className:"soft",textContent:"Asking OSV and GitHub about what this names…"}):null):null,
it.links.length?el("dl",{},...it.links.flatMap((l)=>[el("dt",{textContent:l.odd?"Link that says "+l.says:l.says||"Link"}),el("dd",{className:l.odd?"again":"",textContent:(l.odd?"really goes to ":"")+l.goes})])):null,
it.fields.length?el("dl",{},...it.fields.flatMap(([k,v])=>[el("dt",{textContent:k}),el("dd",{textContent:v})])):null,
it.why?el("p",{className:"again",textContent:it.why}):null,it.connect?el("p",{},el("a",{href:it.connect,target:"_blank",rel:"noreferrer",textContent:"Connect "+it.service+" at Produck"}),", then press again."):null,
el("div",{className:"ask"},el("button",{className:wary?"no":"yes",id:"yes-"+it.id,disabled:off,textContent:off?"Sending…":it.mail?"Send":"Do it",onclick:()=>decide(it,true)}),el("button",{className:wary?"yes":"no",id:"no-"+it.id,disabled:off,textContent:it.mail?"Don’t send":"Don’t",onclick:()=>decide(it,false)}),why),
it.computes?el("div",{className:"ask"},el("button",{className:"no",id:"always-"+it.id,disabled:off,textContent:"Do it, and don’t ask again for this one until Merit stops",onclick:()=>decide(it,true,true)})):null,
el("details",{},el("summary",{textContent:"Exactly what goes out"}),el("pre",{textContent:JSON.stringify(it.request,null,1)})))};
const RANK=["moved","none","agent","service","sum"],DONE={sent:"Sent",no:"Not sent",unknown:"Unknown"};
async function draw(force){let r,s;try{r=await fetch("/__merit/state",{headers:{"x-merit":secret}});s=await r.json()}catch{document.title="Merit stopped";$("waiting").replaceChildren(el("h2",{textContent:"Merit has stopped. Nothing can be sent from here."}));return}
if(r.status===403){$("waiting").replaceChildren(el("h2",{textContent:"This page can look, but not decide."}),el("p",{className:"soft",textContent:"Use the page that Merit opened when it started. Or start Merit again."}));return}
const text=JSON.stringify(s);if(text===shown&&!force)return;shown=text;
const focus=document.activeElement?.id,cursor=document.activeElement?.selectionStart,open=new Set([...document.querySelectorAll("details[open]")].map((d)=>d.closest("article")?.id));
const waiting=s.held.filter((x)=>["waiting","sending","failed"].includes(x.status)).reverse(),done=s.held.filter((x)=>DONE[x.status]);
document.title=waiting.length?"("+waiting.length+") Ask first":"Ask first";
$("waiting").replaceChildren(...(waiting.length?waiting.map(card):[el("h2",{textContent:"Nothing waits for you."}),el("p",{className:"soft",textContent:"When your agent tries to send, pay, change or delete something through Produck, it shows up here."})]));
$("done").replaceChildren(...(done.length?[el("h2",{style:"margin-top:1.6rem",textContent:"Decided"}),...done.map((x)=>el("div",{className:"done",data:{s:x.status}},el("b",{textContent:DONE[x.status]}),el("span",{textContent:x.what+(x.subject?" · "+x.subject:"")+(x.why?" · "+x.why:"")+(x.status!=="no"&&x.receipts.some((y)=>y.level==="bad")?" · "+x.receipts.filter((y)=>y.level==="bad").map((y)=>y.text).join(" "):"")})))]:[]));
for(const id of open)if(id)document.querySelector("#"+CSS.escape(id)+" details")?.setAttribute("open","");
const back=focus&&$(focus);if(back){back.focus();if(cursor!=null&&back.setSelectionRange)back.setSelectionRange(cursor,cursor)}}
draw();setInterval(()=>draw(),700);
</script></body></html>`;
/** The page of a rehearsal. It shows drafts as text, never as HTML, and talks to nobody but this file. */
const PAGE = String.raw`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Dress rehearsal</title><style>
${STYLE}</style></head><body><header><h1>Dress rehearsal</h1><p>Your app is running: <code id="command"></code>. Make a service lie, or take it away, and read what your app would send. <b>No email is delivered.</b></p></header>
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
    if (request.method === "GET" && path === "") { response.writeHead(200, { "content-type": "text/html; charset=utf-8", "content-security-policy": POLICY, "x-content-type-options": "nosniff" }); return response.end(PAGE); }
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

/** Sends that only compute something. They cost credits, so the person decides, but may decide once for a whole session. */
const COMPUTES = ["mistral:post:/v1/chat/completions", "mistral:post:/v1/responses", "mistral:post:/v1/embeddings", "elevenlabs:post:/v1/text-to-speech/{voice_id}", "deepgram:post:/v1/speak", "deepgram:post:/v1/listen", "exa:post:/research", "firecrawl:post:/map", "firecrawl:post:/extract", "tavily:post:/crawl", "tavily:post:/map"];
const KEPT_MS = 30 * 60_000, NAMES = { github: "GitHub", sendgrid: "SendGrid", elevenlabs: "ElevenLabs", paypal: "PayPal", openai: "OpenAI", gitlab: "GitLab" };
const named = (route) => { const id = route.split(":")[0].toLowerCase(); return NAMES[id] ?? id.replace(/(^|-)[a-z]/g, (c) => c.toUpperCase()); };
const plain = (html) => html.replace(/<(style|script)[\s\S]*?<\/\1>/gi, " ").replace(/<\/t[dh]\s*>/gi, " | ").replace(/<(br|hr)\b[^>]*>|<\/(p|div|h\d|li|tr|table|ul|ol|dt|dd|section|article|header|footer|blockquote|pre|option)\s*>/gi, "\n").replace(/<[^>]+>/g, "").replace(/&nbsp;/g, " ").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, "&").split("\n").map((l) => l.replace(/[ \t]+/g, " ").trim()).join("\n").replace(/\n{3,}/g, "\n\n").trim();
/** A request as somebody would read it. What we have no place for is listed under its own name: nothing is left out. */
function toCard(route, request) {
  const [, method = "", path = ""] = /^[^:]+:([^:]+):(.*)$/.exec(route) ?? [], body = request.body && typeof request.body === "object" && !Array.isArray(request.body) ? request.body : {}, mail = route.toLowerCase() === "resend:post:/emails", used = new Set();
  const take = (...names) => { const name = names.find((n) => typeof body[n] === "string"); if (name) used.add(`body.${name}`); return name ? body[name] : ""; };
  const html = mail ? take("html") : "", text = html ? plain(html) : mail ? take("text") : take("content", "text", "message", "body", "input");
  const to = mail ? [body.to ?? []].flat().map(String) : [], who = ["to", "cc", "bcc"].filter((k) => mail && body[k]?.length).map((k) => `${k === "to" ? "To" : k} ${[body[k]].flat().join(", ")}`).join(" · ") || "To nobody";
  if (mail) for (const k of ["to", "cc", "bcc"]) used.add(`body.${k}`);
  const subject = take("subject", "title"), fields = [];
  const walk = (v, at) => {
    if ([...used].some((u) => at === u || at.startsWith(`${u}.`))) return;
    if (v && typeof v === "object" && Object.keys(v).length) for (const [k, x] of Object.entries(v)) walk(x, at ? `${at}.${k}` : k);
    else if (at !== "route_id") fields.push([at === "body.text" && html ? "text, for programs that show no HTML" : at === "headers.Idempotency-Key" ? "so that it can’t arrive twice" : at.replace(/^(body|path_params|query)\./, "").replace(/\.0$/, ""), typeof v === "string" ? v : JSON.stringify(v)]);
  };
  walk(request, "");
  const real = (s) => s.replace(/&#(x[\da-f]+|\d+);?/gi, (_, n) => String.fromCodePoint(Math.min(0x10ffff, /^x/i.test(n) ? parseInt(n.slice(1), 16) : Number(n)))).replace(/&colon;/gi, ":").replace(/&sol;/gi, "/").replace(/&quot;/gi, '"').replace(/&amp;/gi, "&").trim(), host = (s) => /^(?:https?:\/\/)?((?:[\w-]+\.)+[a-z]{2,})/i.exec(s.trim())?.[1].toLowerCase().replace(/^www\./, "");
  // Every address in every tag, as a browser reads it: the first attribute of a name counts.
  const links = [...html.matchAll(/<([a-z][\w-]*)((?:"[^"]*"|'[^']*'|[^'">])*)>/gi)].flatMap((m) => {
    const has = {};
    for (const [, name, a, b, c] of m[2].matchAll(/([^\s=/"']+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"']+)))?/g)) has[name.toLowerCase()] ??= a ?? b ?? c ?? "";
    const tag = m[1].toLowerCase(), says = tag === "a" ? plain(/^[\s\S]*?(?=<\/a>|<a\b|$)/i.exec(html.slice(m.index + m[0].length))[0]) : { img: "image", area: "map", form: "form", button: "button" }[tag] ?? tag;
    return ["href", "src", "action", "formaction", "background", "poster"].filter((k) => has[k]).map((k) => ({ says, goes: real(has[k]), odd: Boolean(tag === "a" && host(says) && host(says) !== host(real(has[k]))) }));
  });
  const verb = { post: "Creates or sends something", put: "Changes something", patch: "Changes something", delete: "Deletes something" }[method.toLowerCase()] ?? "Does something";
  return { service: named(route), what: mail ? `email to ${[body.to ?? [], body.cc ?? [], body.bcc ?? []].flat().join(", ") || "nobody"}` : `${verb}: ${method.toUpperCase()} ${path.replace(/\{([^}]+)\}/g, (all, k) => String(request.path_params?.[k] ?? all))}`, mail, to, who, subject, text, links, fields, computes: COMPUTES.includes(route) };
}

/**
 * Stands between an agent and Produck. What only reads goes through. Anything else ends the agent's code there, and
 * waits on a page for the person. After a yes, exactly the request on the page is sent, by us, in one attempt.
 * It guards against mistakes. An agent that has the key itself, or sends without Produck, isn't stopped.
 */
export async function askFirst({ key, port = 0, upstream, paid = false, timeoutMs = 6000, waitMs = 45_000, check = true, onChange = () => {} } = {}) {
  const secret = randomBytes(32).toString("base64url"), held = new Map(), known = { facts: [], rates: [], literals: [] }, always = new Map(), waiters = new Set(), session = randomBytes(3).toString("hex");
  /** The same message, in whatever order its fields come. A header may change what is done, or for whom; only the key for "don't send twice" doesn't. */
  const people = (b) => (b && typeof b === "object" && !Array.isArray(b) ? { ...b, ...Object.fromEntries(["to", "cc", "bcc", "reply_to"].filter((k) => typeof b[k] === "string").map((k) => [k, [b[k]]])) } : b);
  const sorted = (v) => (Array.isArray(v) ? v.map(sorted) : v && typeof v === "object" ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, sorted(v[k])])) : v);
  const same = (route, request, withKey) => JSON.stringify(sorted([route, { ...request, body: people(request.body), headers: Object.fromEntries(Object.entries(request.headers ?? {}).map(([k, v]) => [k.toLowerCase(), v]).filter(([k]) => withKey || k !== "idempotency-key")) }])), old = (x) => Date.now() - x.at > KEPT_MS;
  const changed = (it) => { onChange(it); for (const look of waiters) look(); };
  const state = { ask: true, protect: true, paid, timeoutMs, key, get also() { return Object.fromEntries(always); } };
  const words = (it, bad = it.receipts.filter((x) => x.level === "bad").map((x) => x.text)) => ({
    waiting: "Still waiting for the person. Nothing was sent. Carry on with something else and ask again later, or end your turn and say that it waits." + (bad.length ? ` Merit found something meanwhile: ${bad.join(" ")} You may put a corrected one forward: it will be held too.` : ""),
    sending: "It is being sent right now. Ask again in a moment.",
    sent: `Sent, after the person's yes. ${it.service} answered ${it.status_code}: ${it.answer}`,
    no: `The person said no${it.why ? `: “${it.why}”` : "."} It was not sent. Don't send it in another way.${it.why ? " You may put a corrected one forward: it will be held too." : ""}`,
    unknown: `${it.why} Don't send it again by yourself.`,
    failed: `${it.why} The person can press Send again.`,
  })[it.status];

  /** Reads of our own, outside the agent's run. Only the fields that we need come back: some records are long. */
  const ask = async (requests) => {
    // Anything that isn't a proper answer keeps its odd shape, so that it isn't taken for "nothing found".
    const slim = (b) => (!b || typeof b !== "object" ? String(b) : Array.isArray(b.vulns) ? { next_page_token: b.next_page_token, vulns: b.vulns.map((v) => ({ id: v.id, aliases: v.aliases, withdrawn: v.withdrawn, database_specific: { severity: v.database_specific?.severity }, affected: (v.affected ?? []).map((a) => ({ package: { name: a.package?.name, ecosystem: a.package?.ecosystem }, ranges: a.ranges })) })) } : typeof b.archived === "boolean" || b.tag_name ? { archived: b.archived, tag_name: b.tag_name, published_at: b.published_at } : Array.isArray(b) || Object.keys(b).length ? { odd: true } : {});
    const code = `async () => Promise.all(${JSON.stringify(requests)}.map(async (r) => { try { const a = await Promise.race([produck.call(r), new Promise((done) => setTimeout(done, 8000))]); return a && !a.body_truncated ? { status: a.status, body: (${slim})(a.body) } : null; } catch { return null; } }))`;
    try {
      const reply = await fetch(`${upstream ?? tested ?? PRODUCK}/mcp`, { method: "POST", signal: AbortSignal.timeout(12_000), headers: { "content-type": "application/json", accept: "application/json, text/event-stream", authorization: `Bearer ${key}` }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "execute", arguments: { code } } }) });
      const list = answerIn(await reply.text()).message.result.structuredContent.result;
      return requests.map((_, i) => (Array.isArray(list) ? list[i] ?? null : null));
    } catch { return requests.map(() => null); }
  };
  const osv = (name, version, ecosystem) => ({ route_id: "osv:post:/v1/query", body: { version, package: { name, ecosystem } } });
  /** Asks OSV and GitHub about what a message names. The card is up already, and a yes doesn't wait for this. */
  const look = async (it) => {
    const found = it.found, all = [...found.packages.map((p) => ({ p, label: `${p.name} ${p.version}`, asks: (p.ecosystem ? [p.ecosystem] : ["npm", "PyPI"]).flatMap((e) => namesOf(p, e).map((name) => osv(name, p.version, e))) })), ...found.projects.map((g) => ({ g, label: `${g.owner}/${g.repo}`, asks: ["", "/releases/latest"].map((end) => ({ route_id: `github:get:/repos/{owner}/{repo}${end}`, path_params: { owner: g.owner, repo: g.repo } })) }))], some = all.slice(0, 6), left = all.slice(6);
    if (!some.length) return;
    it.checking = true;
    const answers = await ask(some.flatMap((x) => x.asks)), mine = some.map((x) => answers.splice(0, x.asks.length));
    const results = some.map((x, i) => x.p && mine[i].map((a, n) => { const r = osvRecords(a); return r && { ...x.asks[n].body.package, ...r }; })), first = it.receipts;
    const say = () => {
      const said = some.flatMap((x, i) => {
        if (x.g) return [aboutProject(x.g, ...mine[i])];
        const given = results[i].filter(Boolean), hit = given.some((f) => holes(f.records).count);
        // "Booking 7.3.1" looks like a package and is none. About such a thing only a hole is worth a sentence.
        if (!hit && x.p.loose && !x.p.ecosystem) return [];
        const about = aboutPackage(x.p, hit || given.length === results[i].length ? given : null), mark = it.marks.find((m) => m.of === x.p);
        if (mark && about.level === "bad") mark.bad = true;
        return [about];
      });
      it.receipts = [...first, ...said].sort((a, b) => (b.level === "bad") - (a.level === "bad"));
    };
    // What is known now, now. The better version comes a moment later.
    say();
    const fixes = some.flatMap((x, i) => (results[i] ?? []).flatMap((f) => { const version = f && f.records.length ? fixFor(x.p.version, f.records, { name: f.name, ecosystem: f.ecosystem }) : null; return version ? [{ f, version, ask: osv(f.name, version, f.ecosystem) }] : []; }));
    if (fixes.length) { for (const [i, a] of (await ask(fixes.map((x) => x.ask))).entries()) { const r = osvRecords(a); if (r && !r.more) fixes[i].f.fix = { version: fixes[i].version, count: holes(r.records).count }; } say(); }
    if (left.length) it.receipts.push({ text: `Not checked, because six at a time is the limit: ${left.map((x) => x.label).join(", ")}.`, level: "unknown" });
    it.checking = false;
  };

  state.onHeld = (notes, run, code) => {
    const at = Date.now(), ids = [];
    for (const k of Object.keys(known)) known[k] = known[k].filter((x) => !old(x)).slice(-3000);
    known.facts.push(...notes.facts.map((f) => ({ ...f, by: named(f.by), at }))); known.rates.push(...notes.rates.filter((r) => r.by).map((r) => ({ ...r, at })));
    known.literals.push(...[...code.matchAll(/\d[\d,]*(?:\.\d+)?/g)].map((m) => ({ value: Number(m[0].replace(/,/g, "")), at })));
    for (const { route, request } of notes.outbox) {
      // A key that the agent gave may mean another order of the same thing.
      const order = same(route, request, true), twin = [...held.values()].find((x) => x.order === order && ["waiting", "sending", "failed"].includes(x.status));
      if (twin) { ids.push(twin.id); continue; }
      const before = [...held.values()].filter((x) => x.same === same(route, request) && ["sent", "unknown"].includes(x.status) && !old(x)).pop(), minutes = before && Math.round((at - before.at) / 60_000);
      // Resend delivers one email per key, however often a request arrives. So after a lost answer the key stays the same.
      const key = (x) => Object.entries(x?.request.headers ?? {}).find(([h]) => h.toLowerCase() === "idempotency-key")?.[1], lost = before?.status === "unknown", ago = before ? (minutes < 1 ? "just now" : `${minutes} minute${minutes === 1 ? "" : "s"} ago`) : "";
      if (route.toLowerCase() === "resend:post:/emails" && !Object.keys(request.headers ?? {}).some((h) => h.toLowerCase() === "idempotency-key")) request.headers = { ...request.headers, "Idempotency-Key": (lost && key(before)) || `merit-${randomUUID()}` };
      const card = toCard(route, request), cut = card.subject.length + 1, all = sources(`${card.subject}\n${card.text}`, { facts: known.facts, rates: known.rates, literals: known.literals.map((l) => l.value), now: at }), inSubject = all.filter((n) => n.at[1] < cut), numbers = all.filter((n) => n.at[0] >= cut).map((n) => ({ ...n, at: n.at.map((x) => x - cut) }));
      const it = { id: `held-${held.size + 1}-${session}`, route, request, same: same(route, request), order, status: "waiting", at, ...card, numbers, inSubject, again: !before ? "" : !lost ? `You already sent ${order === before.order ? "exactly this" : "the same with another key"}, ${ago}.` : `You pressed Send for exactly this ${ago}, and nobody knows if it arrived. ${route.toLowerCase() === "resend:post:/emails" && key({ request }) === key(before) ? "It has the same key, so Resend won't deliver it twice." : "It may arrive twice."}` };
      const whole = `${card.subject}\n${card.text}`, open = blanks(whole), found = claims(whole);
      // A version is one thing, not three numbers. Something that is hardly a package gets no mark.
      const marks = [...found.packages.filter((p) => p.ecosystem || !p.loose).map((p) => ({ of: p, at: p.at, bad: false })), ...open.map((b) => ({ of: b, at: b.at, bad: true }))].sort((a, b) => a.at[0] - b.at[0]).filter((m, i, all) => !all.slice(0, i).some((o) => m.at[0] < o.at[1])), inside = (n, shift) => marks.some((m) => n.at[0] + shift < m.at[1] && n.at[1] + shift > m.at[0]);
      Object.assign(it, { found, marks, numbers: numbers.filter((n) => !inside(n, cut)), inSubject: inSubject.filter((n) => !inside(n, 0)), receipts: open.map((b) => ({ text: `“${b.text}” looks like a blank that nobody filled in.`, level: "bad" })), checking: false });
      if (check) void look(it).catch(() => { it.checking = false; });
      held.set(it.id, it); ids.push(it.id); changed(it);
    }
    if (!ids.length) return;
    const list = ids.map((id) => `${held.get(id).what} (${id})`).join("; ");
    run.result = { held: ids, message: `Held by Merit, not sent: ${list}. The person sees it now and decides. Your code ended there, so don't run it again and don't send it in another way. Ask for the decision with the tool merit_decision.` };
    run.error = null;
  };
  state.tools = (tools) => { for (const t of tools) if (t.name === "execute") t.description += " Merit stands in between: a call that sends, pays or changes something isn't made. It is shown to the person, and your code ends at that call. Put one such call in a run, as the last step."; tools.push({ name: "merit_decision", description: "What the person decided about something that Merit held. Waits up to 45 seconds. Returns: still waiting, sent (with the service's answer), or no (with the reason).", inputSchema: { type: "object", properties: { id: { type: "string", description: "As Merit gave it, such as held-1-3fa9c1. Without it, the newest one." } }, additionalProperties: false }, annotations: { readOnlyHint: true } }); };
  state.decision = async (message, response) => {
    // Some agents give up when nothing arrives for a minute. Spaces before JSON mean nothing, and keep the line open.
    response.writeHead(200, { "content-type": "application/json" });
    response.write(" "); const alive = setInterval(() => response.write(" "), 10_000);
    const id = message.params?.arguments?.id, it = id ? held.get(id) : [...held.values()].pop(), end = Date.now() + waitMs;
    while (it && ["waiting", "sending"].includes(it.status) && Date.now() < end && !response.destroyed) await new Promise((done) => { const go = () => { clearTimeout(timer); waiters.delete(go); done(); }, timer = setTimeout(go, Math.max(1, end - Date.now())); waiters.add(go); });
    clearInterval(alive);
    response.end(JSON.stringify({ jsonrpc: "2.0", id: message.id, result: { content: [{ type: "text", text: it ? words(it) : `Merit doesn't know ${id ?? "of anything that waits"}.` }] } }));
  };

  /** Makes one attempt. Afterwards it was sent, or surely not, or nobody knows. Never two attempts for one yes. */
  const send = async (it) => {
    const mystery = `Nobody knows if it arrived. Look in ${it.service} first.`;
    try {
      const reply = await fetch(`${upstream ?? tested ?? PRODUCK}/mcp`, { method: "POST", redirect: "manual", signal: AbortSignal.timeout(40_000), headers: { "content-type": "application/json", accept: "application/json, text/event-stream", authorization: `Bearer ${key}` }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "execute", arguments: { code: `async () => produck.call(${JSON.stringify(it.request)})` } } }) });
      const body = await reply.text();
      if (reply.status === 401 || reply.status === 403) return Object.assign(it, { status: "failed", why: "Produck didn't accept the key. Nothing was sent." });
      let run = null;
      try { run = answerIn(body).message.result.structuredContent; } catch {}
      const answer = run?.result, missing = [answer?.error, run?.error, answer?.body?.error].some((e) => /service_not_connected/.test(JSON.stringify(e ?? ""))), link = /https:\/\/[^\s"\\]+/.exec(JSON.stringify(run?.connect_url ?? answer?.connect_url ?? answer?.body?.connect_url ?? ""))?.[0];
      if (missing) return Object.assign(it, { status: "failed", why: `${it.service} isn't connected to Produck yet. Nothing was sent.`, connect: link && /(^|\.)tryproduck\.com$/.test(new URL(link).hostname) ? link : undefined });
      if (answer?.error && !answer.status && /preflight|not_found|invalid|unauth/i.test(JSON.stringify(answer.error))) return Object.assign(it, { status: "failed", why: `Produck refused it: ${JSON.stringify(answer.error).slice(0, 200)}. Nothing was sent.` });
      if (!(answer?.status > 0) || answer.status >= 500 || answer.status === 408) return Object.assign(it, { status: "unknown", why: mystery });
      if (answer.status >= 400) return Object.assign(it, { status: "failed", why: `${it.service} refused it: ${answer.status} ${JSON.stringify(answer.body ?? "").slice(0, 300)}. Nothing was sent.` });
      // Some services say 200 and mean no.
      const b = answer.body && typeof answer.body === "object" ? answer.body : {}, trouble = [b.error, b.errors].find((e) => e && (!Array.isArray(e) || e.length));
      // A clear no says nothing else. If it lists what did happen, or is cut off, or is about many at once, then nobody knows.
      const clear = Object.keys(b).every((k) => ["ok", "success", "error", "errors", "message", "code", "status", "detail", "request_id", "warning", "response_metadata"].includes(k)) && !/batch|bulk/i.test(it.route);
      if (answer.body_truncated || ((b.ok === false || b.success === false) && !clear)) return Object.assign(it, { status: "unknown", why: `${mystery} It answered: ${JSON.stringify(answer.body).slice(0, 300)}` });
      if (b.ok === false || b.success === false) return Object.assign(it, { status: "failed", why: `${it.service} said no: ${String(typeof (trouble ?? b.message) === "string" ? trouble ?? b.message : JSON.stringify(trouble ?? b.message ?? "without a reason")).slice(0, 300)}. Nothing was sent.` });
      // One of many may have been refused: then it says so in a list. Deeper down it is somebody's own data.
      const refused = (v) => Object.values(v).some((list) => Array.isArray(list) && list.some((x) => x && typeof x === "object" && (x.ok === false || x.success === false || (Number(x.status ?? x.statusCode ?? x.status_code) >= 400 && Number(x.status ?? x.statusCode ?? x.status_code) < 600) || (x.error && typeof x.error !== "boolean" && !x.id))));
      if (trouble || refused(b)) return Object.assign(it, { status: "unknown", why: `${mystery} It answered: ${JSON.stringify(b).slice(0, 300)}` });
      Object.assign(it, { status: "sent", status_code: answer.status, answer: JSON.stringify(answer.body ?? null).slice(0, 2000) });
    } catch { Object.assign(it, { status: "unknown", why: mystery }); }
  };
  state.local = (request, path, body, response) => {
    const json = (status, value) => { response.writeHead(status, { "content-type": "application/json", "cache-control": "no-store" }); response.end(JSON.stringify(value)); };
    if (request.method === "GET" && path === "") { response.writeHead(200, { "content-type": "text/html; charset=utf-8", "content-security-policy": POLICY, "x-content-type-options": "nosniff", "referrer-policy": "no-referrer" }); return response.end(ASK_PAGE); }
    const given = Buffer.from(String(request.headers["x-merit"] ?? "")), right = Buffer.from(secret);
    if (given.length !== right.length || !timingSafeEqual(given, right) || (request.headers.origin && request.headers.origin !== wire.url)) return json(403, { error: "only the page that Merit opened" });
    if (request.method === "GET" && path === "/__merit/state") return json(200, { held: [...held.values()].map(({ same: _, order: __, found: ___, marks, ...it }) => { const cut = it.subject.length + 1, at = (from, to) => marks.filter((m) => m.at[0] >= from && m.at[1] <= to).map((m) => ({ at: m.at.map((x) => x - from), bad: m.bad })); return { ...it, named: at(cut, Infinity), namedInSubject: at(0, cut - 1) }; }).reverse(), always: [...always.keys()] });
    if (request.method !== "POST" || path !== "/__merit/decide" || request.headers.origin !== wire.url) return json(403, {});
    let told = {};
    try { told = JSON.parse(body); } catch {}
    const it = held.get(told.id);
    if (!it || typeof told.yes !== "boolean") return json(400, {});
    if (!["waiting", "failed"].includes(it.status)) return json(409, { status: it.status });
    if (!told.yes) { Object.assign(it, { status: "no", why: String(told.why ?? "").trim().slice(0, 500) }); changed(it); return json(200, { status: it.status }); }
    // From here on a second yes finds nothing to do.
    Object.assign(it, { status: "sending", why: undefined, connect: undefined }); changed(it);
    if (told.always === true && it.computes) { const keys = (v) => (v && typeof v === "object" ? (Array.isArray(v) ? v.flatMap(keys) : Object.entries(v).flatMap(([k, x]) => [k, ...keys(x)])) : []); always.set(it.route, [...new Set(["route_id", "body", "query", "headers", "path_params", ...keys(it.request)])]); }
    void send(it).then(() => { it.at = Date.now(); changed(it); json(200, { status: it.status }); });
  };
  const wire = await between(state, { upstream, port });
  return { url: wire.url, secret, held, close: () => { for (const look of waiters) look(); wire.close(); } };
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

/** Opens an address in the person's browser. */
const show = (address) => { const [open, ...rest] = process.platform === "win32" ? ["cmd", "/c", "start", "", address] : process.platform === "darwin" ? ["open", address] : ["xdg-open", address]; spawn(open, rest, { stdio: "ignore" }).on("error", () => {}); };

const HELP = `node merit.mjs agent [--paid] [--no-check] [--port 8788] [--no-open]
node merit.mjs rehearse [--check] [--allow address] [--paid] [--port 8789] [--no-open] [--yes] -- <command>
node merit.mjs try [--all] [--as-is] [--paid] [--expect "words"] [--visit url] [--env NAME] [--yes] -- <command>
node merit.mjs run [--paid] [--unplug service] [--port 8788] [--env NAME] [-- <command>]

agent     Stands between your coding agent and Produck. Lookups go through. What would send, pay, change or delete
          something waits on a page until you say yes, with the source of every number in it.
          Package versions and GitHub projects that it names are looked up at OSV and GitHub, through Produck.
      --no-check   don't look those up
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
    if (!has("--no-open")) show(live.url);
    const end = () => { live.close(); setTimeout(() => process.exit(0), 300); };
    process.on("SIGINT", end); process.on("SIGTERM", end);
  } else if (words[0] === "agent") {
    const key = process.env.PRODUCK_API_KEY;
    if (!key) { say("Set PRODUCK_API_KEY first. Merit keeps it, so that your agent doesn't need it."); process.exit(2); }
    const port = Number(value("--port") ?? 8788);
    let live;
    try { live = await askFirst({ key, port, paid: has("--paid"), check: !has("--no-check"), onChange: (it) => say(`[merit] ${{ waiting: "Held", sending: "Sending", sent: "Sent", no: "Not sent", unknown: "Unknown", failed: "Not sent yet" }[it.status]}: ${it.what}${it.why ? `. ${it.why}` : ""}`) }); }
    catch (error) { if (error.code !== "EADDRINUSE") throw error; say(`Something already listens on port ${port}. Is Merit on in another window? If not, add --port ${port + 1}`); process.exit(2); }
    const page = `${live.url}/#${live.secret}`, file = join(homedir(), ".merit-page");
    say(`Ask first is on. Your agent can look things up, and can't send through Produck without you.\n\nAdd it once, and take the direct way to Produck out:\n  claude mcp add --transport http merit ${live.url}/mcp\n  codex mcp add merit --url ${live.url}/mcp\n\nLeave this window open. Press Ctrl+C to stop.`);
    // The address with the secret isn't printed: an agent may be able to read this window.
    if (has("--no-open")) { writeFileSync(file, `${page}\n`, { mode: 0o600 }); say(`The page where you decide: open the address in ${file}`); } else show(page);
    const end = () => { live.close(); if (has("--no-open")) rmSync(file, { force: true }); setTimeout(() => process.exit(0), 300); };
    process.on("SIGINT", end); process.on("SIGTERM", end);
  } else if (words[0] === "run") await runWith(command, { paid: has("--paid"), port: Number(value("--port") ?? (command.length ? 0 : 8788)), unplug: many("--unplug"), env: many("--env") });
  else { say(HELP); process.exit(words[0] ? 1 : 0); }
}
