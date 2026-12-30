import "server-only";
import { gradeWebsite, type CallResult, type Grade } from "./grade";
import { runOnProduck } from "./produck";
import { WEBSITE_ADAPTERS } from "./registry";

const SEARCHES = ["find a company's official website", "look up a company's website by name", "search the web"];
const MAX_SERVICES = 3;
const BATCH_SIZE = 2;

export type Candidate = { id: string; name: string; category: string; routes: string[]; outcome: "tries_out" | "needs_account" | "not_for_this_job" | "bench" };
export type Attempt = Grade & { service: string; routeId: string; ms: number; attempts: number };
export type Tryout = {
  searches: string[];
  candidates: Candidate[];
  attempts: Attempt[];
  winner: string | null;
  backup: string | null;
  accountProblem: boolean;
  ms: number;
};

type Found = { id: string; name: string; category: string; routes: string[] };
type Timed = { result: CallResult; ms: number };

/** Asks Produck who can do the job, then keeps only services that are usable and that we can grade. */
async function openCall(): Promise<Candidate[]> {
  const found = await runOnProduck<Found[]>(
    "search",
    `async () => {
      const seen = new Map();
      await Promise.all(${JSON.stringify(SEARCHES)}.map(async (q) => {
        const { providers = [] } = await produck.search(q, { limit: 5 });
        await Promise.all(providers.map(async (p) => {
          const { candidates = [] } = await produck.search(q, { provider: p.id, limit: 5 });
          const entry = seen.get(p.id) ?? { id: p.id, name: p.name, category: p.category, routes: [] };
          for (const c of candidates) if (c.auth_status !== "connect_required" && !entry.routes.includes(c.routeId)) entry.routes.push(c.routeId);
          seen.set(p.id, entry);
        }));
      }));
      return [...seen.values()];
    }`,
  );
  let trying = 0;
  return found.map((f) => {
    if (f.routes.length === 0) return { ...f, outcome: "needs_account" };
    const adapter = WEBSITE_ADAPTERS[f.id];
    if (!adapter || !f.routes.includes(adapter.routeId)) return { ...f, outcome: "not_for_this_job" };
    return { ...f, outcome: ++trying <= MAX_SERVICES ? "tries_out" : "bench" };
  });
}

async function callServices(ids: string[], company: string): Promise<Timed[]> {
  const calls = ids.map((id) => ({ route_id: WEBSITE_ADAPTERS[id]!.routeId, ...WEBSITE_ADAPTERS[id]!.args(company) }));
  return runOnProduck<Timed[]>(
    "execute",
    `async () => Promise.all(${JSON.stringify(calls)}.map(async (call) => {
      const start = Date.now();
      try { return { result: await produck.call(call), ms: Date.now() - start }; }
      catch (e) { return { result: { error: String(e?.message ?? e).slice(0, 200) }, ms: Date.now() - start }; }
    }))`,
  );
}

/** Makes services prove they can find a company's website, using an answer the user already knows. */
export async function runWebsiteTryout(company: string, expected: string): Promise<Tryout> {
  const started = Date.now();
  const candidates = await openCall();
  const ids = candidates.filter((c) => c.outcome === "tries_out").map((c) => c.id);
  const grade = (id: string, t: Timed, attempts: number): Attempt => ({
    service: id,
    routeId: WEBSITE_ADAPTERS[id]!.routeId,
    ms: t.ms,
    attempts,
    ...gradeWebsite(t.result, WEBSITE_ADAPTERS[id]!.extract, expected),
  });

  const attempts: Attempt[] = [];
  for (let i = 0; i < ids.length; i += BATCH_SIZE) {
    const batch = ids.slice(i, i + BATCH_SIZE);
    const results = await callServices(batch, company);
    batch.forEach((id, n) => attempts.push(grade(id, results[n]!, 1)));
  }
  // One slower retry, alone, for services that were down rather than wrong.
  for (const [n, attempt] of attempts.entries()) {
    if (attempt.verdict !== "unavailable") continue;
    const [again] = await callServices([attempt.service], company);
    attempts[n] = grade(attempt.service, again!, 2);
  }

  const passed = attempts.filter((a) => a.verdict === "right").sort((a, b) => a.ms - b.ms);
  return {
    searches: SEARCHES,
    candidates,
    attempts,
    winner: passed[0]?.service ?? null,
    backup: passed[1]?.service ?? null,
    accountProblem: attempts.filter((a) => a.reason === "out_of_credits").length > 1,
    ms: Date.now() - started,
  };
}
