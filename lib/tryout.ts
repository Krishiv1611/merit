import "server-only";
import { gradeWebsite, type CallResult } from "./grade";
import { runOnProduck } from "./produck";
import { fill, readAnswer, WEBSITE_ADAPTERS } from "./registry";
import type { Attempt, Candidate, RunEvent } from "./types";

const SEARCHES = ["find a company's official website", "look up a company's website by name", "search the web"];
const MAX_SERVICES = 3;
/** Several calls at once can trigger out_of_credits, so only two run together. */
const BATCH_SIZE = 2;

type Found = Omit<Candidate, "outcome">;
type Timed = { result: CallResult; ms: number };
type Job = { company: string; expected: string };

/** Asks Produck who can do the job, then keeps only services that are usable and that we can grade. */
async function openCall(takenOut?: string): Promise<Candidate[]> {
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
  return found.map((f): Candidate => {
    if (f.id === takenOut) return { ...f, outcome: "taken_out" };
    if (f.routes.length === 0) return { ...f, outcome: "needs_account" };
    const adapter = WEBSITE_ADAPTERS[f.id];
    if (!adapter || !f.routes.includes(adapter.routeId)) return { ...f, outcome: "not_for_this_job" };
    return { ...f, outcome: ++trying <= MAX_SERVICES ? "tries_out" : "bench" };
  });
}

async function callServices(services: Candidate[], company: string): Promise<Timed[]> {
  const calls = services.map(({ id }) => ({ route_id: WEBSITE_ADAPTERS[id]!.routeId, ...fill(WEBSITE_ADAPTERS[id]!.request, company) }));
  return runOnProduck<Timed[]>(
    "execute",
    `async () => Promise.all(${JSON.stringify(calls)}.map(async (call) => {
      const start = Date.now();
      try { return { result: await produck.call(call), ms: Date.now() - start }; }
      catch (e) { return { result: { error: String(e?.message ?? e).slice(0, 200) }, ms: Date.now() - start }; }
    }))`,
  );
}

function toAttempt(service: Candidate, timed: Timed, tries: number, job: Job): Attempt {
  const adapter = WEBSITE_ADAPTERS[service.id]!;
  return {
    service: service.id,
    name: service.name,
    routeId: adapter.routeId,
    request: fill(adapter.request, job.company),
    status: timed.result.error ?? timed.result.status ?? "none",
    ms: timed.ms,
    tries,
    ...gradeWebsite(timed.result, (body) => readAnswer(adapter.read, body), job.expected),
  };
}

/** One slower retry, alone, for a service that was down. Wrong answers are never retried. */
async function retryIfDown(service: Candidate, attempt: Attempt, job: Job): Promise<Attempt> {
  if (attempt.verdict !== "unavailable") return attempt;
  const [again] = await callServices([service], job.company);
  return toAttempt(service, again!, 2, job);
}

export function finish(attempts: Attempt[], started: number): RunEvent {
  const passed = attempts.filter((a) => a.verdict === "right").sort((a, b) => a.ms - b.ms);
  return {
    type: "done",
    winner: passed[0]?.service ?? null,
    backup: passed[1]?.service ?? null,
    accountProblem: attempts.filter((a) => a.reason === "out_of_credits").length > 1,
    ms: Date.now() - started,
  };
}

/** Makes services prove they can find a company's website, using an answer the user already knows. */
export async function* runTryout(job: Job): AsyncGenerator<RunEvent> {
  const started = Date.now();
  const candidates = await openCall();
  yield { type: "search", searches: SEARCHES, candidates, ms: Date.now() - started };

  const services = candidates.filter((c) => c.outcome === "tries_out");
  const attempts: Attempt[] = [];
  for (let i = 0; i < services.length; i += BATCH_SIZE) {
    const batch = services.slice(i, i + BATCH_SIZE);
    const results = await callServices(batch, job.company);
    for (const [n, service] of batch.entries()) {
      const attempt = await retryIfDown(service, toAttempt(service, results[n]!, 1, job), job);
      attempts.push(attempt);
      yield { type: "attempt", attempt };
    }
  }
  yield finish(attempts, started);
}

/**
 * The user switched off one service on purpose. Searches again, then asks the
 * remaining services one at a time, the tested backup first, until one is right.
 */
export async function* runTakeout(job: Job & { takenOut: string; backup: string | null }): AsyncGenerator<RunEvent> {
  const started = Date.now();
  const candidates = await openCall(job.takenOut);
  yield { type: "search", searches: SEARCHES, candidates, ms: Date.now() - started };

  const services = candidates
    .filter((c) => c.outcome === "tries_out")
    .sort((a, b) => Number(b.id === job.backup) - Number(a.id === job.backup));
  const attempts: Attempt[] = [];
  for (const service of services) {
    const [first] = await callServices([service], job.company);
    const attempt = await retryIfDown(service, toAttempt(service, first!, 1, job), job);
    attempts.push(attempt);
    yield { type: "attempt", attempt };
    if (attempt.verdict === "right") break;
  }
  yield finish(attempts, started);
}
