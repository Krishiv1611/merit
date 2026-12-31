import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it, vi } from "vitest";
import { Failed, inFile, inMemory, inRedis, readReply, understudy, viaProduck, type Source } from "../public/understudy.mjs";

const source = (name: string, get: Source["get"]) => ({ name, get: vi.fn(get) });
const works = (name: string, value: unknown = 7) => source(name, async () => value);
const breaks = (name: string, why = "is down", waitSeconds?: number) => source(name, async () => { throw new Failed(why, waitSeconds); });
const number = (v: unknown) => typeof v === "number" && v > 0;
/** What a service or Produck can send back when something is wrong. */
const BAD = {
  "an error": { status: 500, body: { error: "internal" } },
  "too many requests": { status: 429, body: {} },
  "a failure hidden in a 200": { status: 200, body: { message: "Service temporarily unavailable" } },
  "an error hidden in a 200": { status: 200, body: { error: "quota", data: null } },
  "a tool that failed": { status: 502, body: { error: "composio_tool_failed" } },
  "a reply that was cut off": { status: 200, body: '{"rate": 9', body_truncated: true },
  "credits that ran out": { error: "out_of_credits" },
  "nothing at all": undefined,
};

it("asks nobody else when the main service answers", async () => {
  const main = works("Main"), standIn = works("Second", 8);
  expect(await understudy({ main, standIn, valid: number })("x")).toMatchObject({ value: 7, by: "main", service: "Main", why: [] });
  expect(standIn.get).not.toHaveBeenCalled();
});
it.each(Object.entries(BAD))("puts the understudy on after %s, without help from the contract", async (_, raw) => {
  const main = source("Main", async () => readReply(raw));
  const answer = await understudy({ main, standIn: works("Second"), valid: () => true })("x");
  expect(answer).toMatchObject({ value: 7, by: "understudy", service: "Second" });
  expect(answer.why).toEqual([expect.stringMatching(/^Main /)]);
});
it("puts the understudy on when the main service throws or never answers", async () => {
  const thrown = source("Main", async () => { throw new TypeError("fetch failed"); });
  expect(await understudy({ main: thrown, standIn: works("Second") })("x")).toMatchObject({ by: "understudy" });
  let stopped = false;
  const silent = source("Main", (_, signal) => new Promise(() => signal.addEventListener("abort", () => (stopped = true))));
  expect(await understudy({ main: silent, standIn: works("Second"), timeoutMs: 30 })("x")).toMatchObject({ by: "understudy", why: ["Main didn't answer in time"] });
  expect(stopped).toBe(true);
});
it("lets normal replies through, even when they carry a message or a page of text", () => {
  expect(readReply({ status: 200, body: { rate: 9, message: "ok" } })).toEqual({ rate: 9, message: "ok" });
  expect(readReply({ status: 200, body: "<html>a page</html>" })).toBe("<html>a page</html>");
  expect(readReply({ status: 200, body: { error: null, rate: 9 } })).toEqual({ error: null, rate: 9 });
  expect(readReply({ status: 200, body: [] })).toEqual([]);
});
it("asks a busy understudy once more, after the wait it asked for, and not when the wait is long", async () => {
  const at: number[] = [];
  const busy = source("Second", async () => { at.push(Date.now()); if (at.length === 1) throw new Failed("is busy", 0.06); return 7; });
  expect(await understudy({ main: breaks("Main"), standIn: busy })("x")).toMatchObject({ value: 7, by: "understudy" });
  expect(at[1]! - at[0]!).toBeGreaterThanOrEqual(55);
  const slow = breaks("Second", "is busy", 30);
  await expect(understudy({ main: breaks("Main"), standIn: slow })("x")).rejects.toThrow("Nobody could answer");
  expect(slow.get).toHaveBeenCalledTimes(1);
});
it("goes back to the main service after its wait, when the understudy is down", async () => {
  let asked = 0;
  const main = source("Main", async () => { if (++asked === 1) throw new Failed("is busy", 0.05); return 7; });
  const standIn = breaks("Second");
  expect(await understudy({ main, standIn })("x")).toMatchObject({ value: 7, by: "main", why: ["Main is busy", "Second is down"] });
  expect(standIn.get).toHaveBeenCalledTimes(1);
});
it("reads the wait a service asks for", () => {
  try { readReply({ status: 429, headers: { "retry-after": "3" }, body: {} }); expect.unreachable(); } catch (error) { expect(error).toMatchObject({ waitSeconds: 3 }); }
});
it("never shows a value that breaks the contract", async () => {
  const error = await understudy({ main: works("Main", -1), standIn: works("Second", "seven"), valid: number })("x").catch((e) => e);
  expect(error).toMatchObject({ name: "NobodyAnswered", why: [expect.stringMatching(/^Main /), expect.stringMatching(/^Second /)] });
});
it("asks nobody else, and shows no old reply, when the question itself is the problem", async () => {
  const standIn = works("Second"), keep = inMemory();
  await keep.set('"x"', { value: 7, service: "Main", at: "2027-01-01" });
  const main = source("Main", async () => { throw Object.assign(new Error("knows two of them"), { final: true }); });
  await expect(understudy({ main, standIn, keep })("x")).rejects.toMatchObject({ why: ["Main knows two of them"] });
  expect(standIn.get).not.toHaveBeenCalled();
});
it("tells the contract which question was asked", async () => {
  const valid = vi.fn(() => true);
  await understudy({ main: works("Main"), valid })({ from: "USD" });
  expect(valid).toHaveBeenCalledWith(7, { from: "USD" });
});
it("falls back to the last good reply for the same question only, and says when it was given", async () => {
  let up = true, clock = 1000;
  const main = source("Main", async () => { if (!up) throw new Failed("is down"); return 7; });
  const ask = understudy({ main, standIn: breaks("Second"), keep: inMemory(), now: () => clock });
  await ask("Mumbai");
  up = false; clock = 99_000;
  expect(await ask("Mumbai")).toMatchObject({ value: 7, by: "last good reply", service: "Main", at: new Date(1000).toISOString(), why: [expect.any(String), expect.any(String)] });
  await expect(ask("Tokyo")).rejects.toThrow("Nobody could answer");
});
it("doesn't let a slow old call replace a newer reply", async () => {
  let clock = 1000, release = () => {};
  const keep = inMemory();
  const slow = understudy({ main: source("Main", () => new Promise((r) => { release = () => r("old"); })), keep, now: () => clock })("x");
  await vi.waitFor(() => expect(release.name).toBe("release"));
  clock = 2000;
  await understudy({ main: works("Main", "new"), keep, now: () => clock })("x");
  release();
  await slow;
  expect(await understudy({ main: breaks("Main"), keep })("x")).toMatchObject({ value: "new" });
});
it("goes on when the store fails or hangs", async () => {
  const broken = { get: async () => { throw new Error("no"); }, set: async () => { throw new Error("no"); } };
  expect(await understudy({ main: works("Main"), keep: broken })("x")).toMatchObject({ value: 7 });
  await expect(understudy({ main: breaks("Main"), keep: broken })("x")).rejects.toThrow("Nobody could answer");
  const hangs = { get: () => new Promise<never>(() => {}), set: () => new Promise<never>(() => {}) };
  expect(await understudy({ main: works("Main"), keep: hangs, storeMs: 20 })("x")).toMatchObject({ value: 7 });
});
it("keeps replies through a restart, in a file", async () => {
  const folder = mkdtempSync(join(tmpdir(), "keep-"));
  try {
    const path = join(folder, "replies.json");
    const first = understudy({ main: works("Main"), keep: inFile(path) });
    await Promise.all([first("Mumbai"), first("Tokyo")]);
    for (const city of ["Mumbai", "Tokyo"]) expect(await understudy({ main: breaks("Main"), keep: inFile(path) })(city)).toMatchObject({ value: 7, by: "last good reply" });
  } finally { rmSync(folder, { recursive: true, force: true }); }
});
it("keeps replies in Redis, over plain HTTP", async () => {
  const kept = new Map<string, string>();
  const fetch = vi.fn(async (_: unknown, init?: RequestInit) => { const [verb, key, value] = JSON.parse(String(init!.body)); if (verb === "SET") kept.set(key, value); return Response.json({ result: verb === "GET" ? kept.get(key) ?? null : "OK" }); });
  const keep = inRedis({ url: "https://redis.test", token: "t", fetch: fetch as typeof globalThis.fetch });
  await understudy({ main: works("Main"), keep })("Mumbai");
  expect(await understudy({ main: breaks("Main"), keep })("Mumbai")).toMatchObject({ value: 7, by: "last good reply" });
});
it("keeps the wait a busy service asks for, though Produck marks that reply as an error", async () => {
  const reply = { result: { isError: true, structuredContent: { error: null, result: { status: 429, headers: { "retry-after": "2" }, body: { error: "rate limited" } } } } };
  await expect(viaProduck({ key: "k", fetch: (async () => Response.json(reply)) as typeof fetch })({ route_id: "a:get:/b" })).rejects.toMatchObject({ message: "is busy", waitSeconds: 2 });
});
it("asks through Produck, and tells a failed router from a failed service", async () => {
  const answer = (body: unknown, status = 200) => vi.fn(async () => new Response(typeof body === "string" ? body : JSON.stringify(body), { status })) as unknown as typeof globalThis.fetch;
  const run = (result: unknown, error: unknown = null) => ({ result: { structuredContent: { result, error } } });
  const ask = (f: typeof globalThis.fetch) => viaProduck({ key: "k", fetch: f })({ route_id: "a:get:/b", query: { q: 'it"s' } });
  const good = answer(run({ status: 200, body: { rate: 9 } }));
  expect(await ask(good)).toEqual({ rate: 9 });
  const { params } = JSON.parse((good as unknown as ReturnType<typeof vi.fn>).mock.calls[0]![1].body);
  expect(params).toMatchObject({ name: "execute", arguments: { code: expect.stringContaining('"q":"it\\"s"') } });
  await expect(ask(answer("<h1>503</h1>", 503))).rejects.toThrow("Produck answered 503");
  await expect(ask(answer("<h1>hello</h1>"))).rejects.toThrow("Produck");
  await expect(ask(answer(run(null, "timeout")))).rejects.toThrow("timeout");
  await expect(ask(answer(run({ status: 500, body: {} })))).rejects.toThrow("answered 500");
});
