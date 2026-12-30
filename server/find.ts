import "server-only";
import { createHmac, hkdfSync, timingSafeEqual } from "node:crypto";
import { CONFIRM_SEARCHES, searchesFor } from "@/lib/merit";
import { READ_PAGE } from "@/lib/page";
import { fillTemplate, planFor, SLOT_JOINED, type Param, type Template } from "@/lib/plan";
import { understand, type Raw, type Reply } from "@/lib/reply";
import type { Ask, ColumnResult, FindJob, Passed, Service } from "@/lib/types";
import { runOnProduck } from "./produck";

/** What Produck tells us about a route, trimmed inside Produck so only this travels. */
type Offer = { id: string; name: string; usable: number; routes: { id: string; method: string; auth: string; fields: Param[] }[] };

/**
 * Runs inside Produck's `search` tool. Collects the services offered for each
 * phrase, in Produck's order, with the input fields of routes that only read
 * and that this account can use.
 */
const FIND = `async () => {
  const phrases = PHRASES;
  // A POST is only safe when its address says that it looks something up.
  const reads = (c) => c.method === "GET" || (c.method === "POST" && ["search", "query", "lookup"].includes(c.path.split("/").pop().toLowerCase()));
  const fieldsOf = ({ schema = {} }) => {
    const follow = (s) => (s && s.$ref ? (schema.references || {})[s.$ref] || {} : s || {});
    const field = (name, where, required, s, extra = {}) => {
      const t = follow(s);
      const example = extra.example ?? t.example;
      return { name, in: where, required: !!required, type: typeof t.type === "string" ? t.type : undefined, choices: !!t.enum, example: example == null ? undefined : String(example).slice(0, 40), joined: /underscores? instead of spaces/i.test(extra.description || t.description || "") || undefined };
    };
    const outside = (schema.parameters || []).map(follow).filter((p) => p.in === "query" || p.in === "path").map((p) => field(p.name, p.in, p.required, p.schema, p));
    const json = follow(((schema.requestBody || {}).content || {})["application/json"]?.schema);
    const inside = Object.entries(json.properties || {}).map(([name, s]) => field(name, "body", (json.required || []).includes(name), s));
    // Some routes have dozens of settings. Keep the ones that decide what we can send.
    const first = (f) => f.required || /schema$/i.test(f.name);
    const all = [...outside, ...inside];
    return [...all.filter(first), ...all.filter((f) => !first(f))].slice(0, 30);
  };
  const offers = [];
  const lists = await Promise.all(phrases.map((phrase) => produck.search(phrase, { limit: 6 })));
  await Promise.all(lists.map(async (list, n) => Promise.all((list.providers || []).map(async (p, place) => {
    const { candidates = [] } = await produck.search(phrases[n], { provider: p.id, limit: 10 });
    const usable = candidates.filter((c) => reads(c) && c.auth_status !== "connect_required").slice(0, 2);
    offers.push({ n, place, id: p.id, name: p.name, usable: usable.length, locked: candidates.some((c) => c.auth_status === "connect_required"),
      routes: await Promise.all(usable.map(async (c) => ({ id: c.routeId, method: c.method, auth: c.auth_status, fields: fieldsOf(await produck.getRoute(c.routeId)) }))) });
  }))));
  // Alternate between the phrases so that neither fills every seat.
  return offers.sort((a, b) => a.place - b.place || a.n - b.n);
}`;

/** Signing uses a key of its own, made from the Produck key, so a signature says nothing about that key. */
const secret = () => {
  const key = process.env.PRODUCK_API_KEY;
  if (!key) throw new Error("PRODUCK_API_KEY is not set on the server.");
  return Buffer.from(hkdfSync("sha256", key, "", "merit-ask-signing", 32));
};
const signature = (t: Template, paid: boolean) => createHmac("sha256", secret()).update(`merit-ask-2:${paid}:${JSON.stringify(t)}`).digest("base64url");

export async function findServices(job: FindJob, key?: string): Promise<Service[]> {
  const phrases = job.purpose === "answer" ? searchesFor(job.column, job.from) : CONFIRM_SEARCHES;
  const offers = await runOnProduck<Offer[]>("search", FIND.replace("PHRASES", () => JSON.stringify(phrases)), key);
  const services = new Map<string, Service>();
  for (const offer of offers) {
    const service = services.get(offer.id) ?? { id: offer.id, name: offer.name, asks: [] };
    services.set(offer.id, service);
    for (const route of offer.routes) {
      if (service.asks.length >= 2 || service.asks.some((a) => a.template.route_id === route.id)) continue;
      const template = planFor({ id: route.id, method: route.method, params: route.fields }, job.column, job.inputs, job.purpose === "answer");
      if (!template) continue;
      const paid = route.auth !== "public";
      service.asks.push({ service: offer.id, name: offer.name, paid, template, sig: signature(template, paid) });
    }
    service.passedOver = service.asks.length ? undefined : offer.routes.length ? "its form asks for something else" : "needs an account for this";
  }
  return [...services.values()];
}

/** Signs a request that came from a file of ours rather than from a search. */
export const signAsk = (ask: Omit<Ask, "sig">): Ask => ({ ...ask, sig: signature(ask.template, ask.paid) });

/** Signs everything in a saved column that the page may ask again. */
export function signResult(result: ColumnResult): ColumnResult {
  const sign = (p: Passed | null) => p && { ...p, ask: signAsk(p.ask) };
  return { ...result, winner: sign(result.winner), backup: sign(result.backup), ...(result.confirm && { confirm: result.confirm.map((c) => ({ ...c, ask: signAsk(c.ask) })) }) };
}

export function isOurs(ask: Ask): boolean {
  try {
    const given = Buffer.from(String(ask.sig));
    const ours = Buffer.from(signature(ask.template, ask.paid === true));
    return given.length === ours.length && timingSafeEqual(given, ours);
  } catch {
    return false;
  }
}

/** Produck ends a run at 15 s. Giving up earlier would leave the call unfinished, which may keep its credits on hold. */
const CALL_LIMIT_MS = 13_000;

/** Runs inside Produck. Follows a page's redirect when it leads to the same name, and turns a page into its facts. */
const ASK = `async () => {
  const start = Date.now();
  const readPage = READ_PAGE;
  const request = REQUEST, slot = SLOT_NAME, given = INPUT;
  const plain = (v) => v.normalize("NFKD").replace(/\\p{M}/gu, "").toLowerCase().replace(/[^\\p{L}\\p{N}]+/gu, " ").trim();
  const [, name, kind] = /^(.*?)(?: \\(([^)]+)\\))?$/.exec(given);
  const slow = new Promise((done) => setTimeout(() => done({ error: "took too long" }), LIMIT_MS));
  const work = (async () => {
    let r, hops = 0;
    for (;;) {
      r = await produck.call(request);
      const to = slot && [301, 302, 303, 307, 308].includes(r.status) && r.headers && r.headers.location;
      if (!to) break;
      const next = hops++ < 2 && to.split("?")[0].split("/").map((s) => { try { return decodeURIComponent(s); } catch { return s; } }).find((s) => plain(s) === plain(name) || plain(s).startsWith(plain(name) + " "));
      if (!next) return { status: 404 };
      request.path_params[slot] = next;
    }
    const wait = r.status === 429 && r.headers ? Number(r.headers["retry-after"]) || undefined : undefined;
    let body = r.body, several = false;
    if (r.status === 200 && typeof body === "string" && /<[a-z!]/i.test(body.slice(0, 500))) {
      const page = readPage(body);
      several = !page && /\\brefers? to\\b/i.test(body.slice(0, 20000));
      // "Beat (company)" that ends up at a record label is something else.
      const other = page && hops && kind && !plain(page.text[0] || "").split(" ").includes(plain(kind));
      if (!several && (!page || other)) return { status: 404 };
      body = several ? { type: "disambiguation" } : page;
    }
    return { status: r.status, error: r.error, body, body_truncated: r.body_truncated, wait, several };
  })().catch((e) => ({ error: String((e && e.message) || e).slice(0, 120) }));
  return { raw: await Promise.race([work, slow]), ms: Date.now() - start };
}`;

export async function askService(ask: Ask, input: string, key?: string): Promise<Reply> {
  const slot = Object.entries(ask.template.path_params ?? {}).find(([, v]) => v === SLOT_JOINED)?.[0] ?? null;
  const parts: Record<string, string> = { READ_PAGE, REQUEST: JSON.stringify(fillTemplate(ask.template, input)), SLOT_NAME: JSON.stringify(slot), INPUT: JSON.stringify(input), LIMIT_MS: `${CALL_LIMIT_MS}` };
  const code = ASK.replace(/\b(READ_PAGE|REQUEST|SLOT_NAME|INPUT|LIMIT_MS)\b/g, (gap) => parts[gap]!);
  const { raw, ms } = await runOnProduck<{ raw: Raw & { several?: boolean }; ms: number }>("execute", code, key);
  // A free lookup that has nothing under this name has answered.
  if (raw?.status === 404 && !ask.paid) return { ok: true, body: {}, note: `has ${slot ? "no page" : "nothing"} for “${input}”`, ms };
  return understand(raw?.several ? { ...raw, note: `lists several things called “${input}”` } : raw, ms);
}
