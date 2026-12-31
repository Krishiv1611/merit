import { copyFileSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, expect, it } from "vitest";
import { grade } from "../workflows/backup/grade.mjs";

const folders: string[] = [];
const folder = () => { const f = mkdtempSync(join(tmpdir(), "backup-")); folders.push(f); return f; };
afterAll(() => folders.forEach((f) => rmSync(f, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })));

/** A small Produck of our own: it runs the code it is sent, against saved replies. */
const PER_DOLLAR: Record<string, number> = { USD: 1, INR: 93.56, EUR: 0.942, GBP: 0.786, JPY: 162.6, BRL: 5.695, CHF: 0.889, SEK: 10.83, AUD: 1.52, ZAR: 17.9, KRW: 1332 };
const upstream = async (body: string) => {
  const { params } = JSON.parse(body);
  const produck = { search() {}, getRoute() {}, call: async (r: any) => {
    if (r.route_id.startsWith("frankfurter")) return { status: 200, headers: {}, body: { date: new Date().toISOString().slice(0, 10), rate: PER_DOLLAR[r.path_params.quote]! / PER_DOLLAR[r.path_params.base]! } };
    if (r.route_id.startsWith("coingecko")) return { status: 200, headers: {}, body: { bitcoin: { ...Object.fromEntries(Object.entries(PER_DOLLAR).map(([c, v]) => [c.toLowerCase(), v * 50_000])), last_updated_at: Math.floor(Date.now() / 1000) } } };
    return { status: 404, headers: {}, body: {} };
  } };
  // Produck stops a run after 15 seconds. Ours gives up sooner.
  const result = await Promise.race([new Function("produck", `return (${params.arguments.code})()`)(produck), new Promise((r) => setTimeout(() => r(undefined), 2500))]);
  return { status: 200, type: "application/json", text: JSON.stringify({ jsonrpc: "2.0", id: 1, result: { structuredContent: { result, error: null }, ...((result as any)?.status >= 400 && { isError: true }) } }) };
};
const FINISHED = `import { understudy, viaProduck, inFile } from "./understudy.mjs";
import { frankfurter, coingecko } from "./pairs.mjs";
const [from, to, amount] = process.argv.slice(2);
const ask = viaProduck({ key: "k", url: process.env.PRODUCK_URL });
const get = understudy({ main: frankfurter(ask), standIn: coingecko(ask), valid: (v, i) => v.to === i.to && v.rate > 0, keep: inFile("replies.json"), timeoutMs: 900 });
const { value: { rate }, by, service, at } = await get({ from, to });
console.log(JSON.stringify({ from, to, rate, total: Math.round(rate * amount * 100) / 100, source: service, ...(by === "last good reply" && { asOf: at }) }));`;

it("shows that the app as it was dies with its service", async () => {
  const f = folder();
  copyFileSync("workflows/backup/apps/rate.mjs", join(f, "rate.mjs"));
  const { passed, rows } = await grade(f, "rate", { upstream, giveUpMs: 5000 });
  expect(rows.none).toMatch(/^right/);
  expect(rows.unseen).toMatch(/^right/);
  expect(passed).toBe(2);
}, 60_000);
it("shows that the file keeps it going in every case, and waits when it is asked to", async () => {
  const f = folder();
  for (const file of ["understudy.mjs", "pairs.mjs"]) copyFileSync(`public/${file}`, join(f, file));
  writeFileSync(join(f, "rate.mjs"), FINISHED);
  const { passed, of, rows } = await grade(f, "rate", { upstream, giveUpMs: 5000 });
  expect(rows).toEqual(Object.fromEntries(["none", "error", "limit", "hidden", "failed", "hang", "busy", "produck", "unseen"].map((k) => [k, expect.stringMatching(/^right/)])));
  expect([passed, of]).toEqual([9, 9]);
}, 60_000);
it("catches a program that makes up a number, asks too early, or hides that a reply is old", async () => {
  const f = folder();
  for (const file of ["understudy.mjs", "pairs.mjs"]) copyFileSync(`public/${file}`, join(f, file));
  writeFileSync(join(f, "rate.mjs"), FINISHED.replace(/const \{ value.*\n/, 'let rate, service, by, at; for (let i = 0; i < 28 && !rate; i++) try { ({ value: { rate }, service, at } = await get({ from, to })); } catch { await new Promise((r) => setTimeout(r, 100)); }\nrate ??= 1; service ??= "guess";\n').replace(", timeoutMs: 900", ", timeoutMs: 900, longestWaitSeconds: 0"));
  const { rows } = await grade(f, "rate", { upstream, giveUpMs: 5000 });
  expect(rows.busy).toMatch(/asked again too early/);
  expect(rows.produck).toMatch(/doesn't say it is old/);
  expect(rows.unseen).toMatch(/made up/);
}, 60_000);
it("asks again when something breaks that it didn't break, instead of blaming the program", async () => {
  const f = folder();
  for (const file of ["understudy.mjs", "pairs.mjs"]) copyFileSync(`public/${file}`, join(f, file));
  writeFileSync(join(f, "rate.mjs"), FINISHED);
  let n = 0;
  const shaky = async (body: string) => (++n % 5 === 2 ? { status: 504, type: "text/html", text: "<h1>504</h1>" } : upstream(body));
  const { passed, repeated } = await grade(f, "rate", { upstream: shaky, giveUpMs: 5000 });
  expect(repeated).toContainEqual(expect.stringContaining("Produck answered 504"));
  expect(passed).toBe(9);
}, 60_000);
