/**
 * Keeps an app going when a service it depends on stops. One file, no dependencies, Node 22 or a browser.
 *
 *   main service  →  its understudy  →  the last good reply, with its date  →  an honest error
 *
 *   const ask = viaProduck({ key: process.env.PRODUCK_API_KEY });
 *   const rate = understudy({
 *     main:    { name: "Frankfurter", get: async ({ from, to }, signal) => (await ask({ route_id: "...", ... }, signal)).rate },
 *     standIn: { name: "CoinGecko",   get: async ({ from, to }, signal) => ... },   // the same shape as main
 *     valid:   (value, input) => value > 0,                                          // what can't be right is never shown
 *     keep:    inFile("replies.json"),
 *   });
 *   const { value, by, service, at } = await rate({ from: "USD", to: "INR" });
 *
 * For reading only. Never put it around a call that sends, pays, posts or deletes: that could happen twice.
 * From Merit, https://merit-theta-six.vercel.app
 */

/** A service that didn't answer. `waitSeconds` is how long it asked us to wait. */
export class Failed extends Error {
  constructor(why, waitSeconds) { super(why); this.name = "Failed"; this.waitSeconds = waitSeconds; }
}
/** Nobody could answer. `why` has one line for each service that was asked. */
export class NobodyAnswered extends Error {
  constructor(why) { super(`Nobody could answer. ${why.join(". ")}.`); this.name = "NobodyAnswered"; this.why = why; }
}

const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
async function within(ms, run) {
  const stop = new AbortController();
  let timer;
  const late = new Promise((_, reject) => { timer = setTimeout(() => { reject(new Failed("didn't answer in time")); stop.abort(); }, ms); });
  try { return await Promise.race([run(stop.signal), late]); } finally { clearTimeout(timer); }
}

/** Puts a main service, its understudy and the last good reply behind one call. */
export function understudy({ main, standIn, valid = (value) => value !== null && value !== undefined, keep, timeoutMs = 8000, longestWaitSeconds = 5, storeMs = 1000, now = Date.now }) {
  const kept = (key) => (keep ? within(storeMs, () => keep.get(key)).catch(() => null) : null);
  return async (input) => {
    const key = JSON.stringify(input) ?? "";
    const why = [];
    const ask = async ([by, source]) => {
      const at = new Date(now()).toISOString();
      const value = await within(timeoutMs, (signal) => source.get(input, signal));
      if (!valid(value, input)) throw new Failed("gave an answer that can't be right");
      const old = await kept(key);
      if (keep && !(old?.at > at)) await within(storeMs, () => keep.set(key, { value, service: source.name, at })).catch(() => {});
      return { value, by, service: source.name, at, why };
    };
    const waiting = [];
    for (const part of [["main", main], ["understudy", standIn]].filter(([, source]) => source)) {
      try { return await ask(part); } catch (error) {
        why.push(`${part[1].name} ${error instanceof Failed ? error.message : String(error?.message ?? error).slice(0, 160)}`);
        // The question itself has no single answer. Asking someone else would only hide that.
        if (error?.final) throw new NobodyAnswered(why);
        if (error?.waitSeconds > 0 && error.waitSeconds <= longestWaitSeconds) waiting.push({ part, until: Date.now() + error.waitSeconds * 1000 });
      }
    }
    // Nobody else is left. Those who only asked for a moment are asked once more, the soonest first.
    for (const { part, until } of waiting.sort((a, b) => a.until - b.until)) {
      await sleep(Math.max(0, until - Date.now()) + 20);
      try { return await ask(part); } catch {}
    }
    const old = await kept(key);
    if (old) return { value: old.value, by: "last good reply", service: old.service, at: old.at, why };
    throw new NobodyAnswered(why);
  };
}

/** Words that only ever describe a failure, or the status around one. */
const ABOUT_FAILURE = new Set(["message", "error", "errors", "detail", "code", "status", "success", "ok", "request_id"]);

/** Takes what `produck.call` returned and gives the body, or throws. A status of 200 doesn't mean the service worked. */
export function readReply(raw) {
  if (!raw) throw new Failed("sent nothing back");
  if (raw.error) throw new Failed(raw.error === "out_of_credits" ? "was refused, because credits are used up or on hold" : `failed: ${String(raw.error).slice(0, 80)}`);
  if (raw.status === 429) throw new Failed("is busy", Number(raw.headers?.["retry-after"]) || undefined);
  if (raw.status !== 200) throw new Failed(`answered ${raw.status ?? "nothing"}`);
  const { body } = raw;
  if (raw.body_truncated) throw new Failed("sent a reply that was cut off");
  if (body === null || body === undefined || body === "") throw new Failed("sent an empty reply");
  if (typeof body === "object" && !Array.isArray(body)) {
    const names = Object.keys(body);
    if (body.error || (names.length && names.every((name) => ABOUT_FAILURE.has(name)) && (body.message || body.errors || body.detail))) throw new Failed("said it worked, but sent an error");
  }
  return body;
}

/** Asks one route through Produck's `execute`. Returns (request, signal) => body. */
export function viaProduck({ key, url = "https://agentic.tryproduck.com/mcp", fetch = globalThis.fetch }) {
  return async (request, signal) => {
    const code = `async () => { const r = await produck.call(${JSON.stringify(request)}); return { status: r.status, body: r.body, headers: r.headers, body_truncated: r.body_truncated, error: r.error }; }`;
    const response = await fetch(url, {
      method: "POST",
      signal,
      headers: { authorization: `Bearer ${key}`, "content-type": "application/json", accept: "application/json, text/event-stream" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "execute", arguments: { code } } }),
    });
    const run = response.ok ? (await response.json().catch(() => null))?.result?.structuredContent : null;
    if (!run) throw new Failed(`couldn't be asked: Produck answered ${response.status}`);
    if (run.error) throw new Failed(`failed: ${String(run.error?.message ?? run.error).slice(0, 80)}`);
    return readReply(run.result);
  };
}

/** Keeps replies while the program runs. A restart, or a hosted app, forgets them: use a file or Redis there. */
export function inMemory() {
  const all = new Map();
  return { get: async (key) => all.get(key) ?? null, set: async (key, entry) => { all.set(key, entry); } };
}

/** Keeps replies in one JSON file. */
export function inFile(path) {
  let turn = Promise.resolve();
  const read = async (fs) => JSON.parse(await fs.readFile(path, "utf8").catch(() => "{}"));
  return {
    get: async (key) => (await read(await import("node:fs/promises")))[key] ?? null,
    set: (key, entry) => (turn = turn.catch(() => {}).then(async () => {
      const fs = await import("node:fs/promises");
      const all = { ...(await read(fs)), [key]: entry };
      // Written beside it first, so that a crash can't leave half a file.
      await fs.writeFile(`${path}.new`, JSON.stringify(all));
      await fs.rename(`${path}.new`, path);
    })),
  };
}

/** Keeps replies in Redis over HTTP (Upstash), for apps that run on a server you don't own. */
export function inRedis({ url, token, days = 30, name = "understudy", fetch = globalThis.fetch }) {
  const send = async (...command) => {
    const response = await fetch(url, { method: "POST", headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, body: JSON.stringify(command) });
    if (!response.ok) throw new Error(`Redis answered ${response.status}`);
    return (await response.json()).result;
  };
  return {
    get: async (key) => JSON.parse((await send("GET", `${name}:${key}`)) ?? "null"),
    set: async (key, entry) => { await send("SET", `${name}:${key}`, JSON.stringify(entry), "EX", String(days * 86_400)); },
  };
}
