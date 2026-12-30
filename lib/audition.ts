/** Which service gets your answers right? One question, a few answers you know, and the winner comes back ready to call. */
import { callFor, fileFor } from "./call";
import { describeRule, type Check, type Mark } from "./learn";
import { Merit } from "./merit";
import type { Passed, Ports, Trial } from "./types";

export type Question = { want: string; kind: string; known: [string, string][] };
export type Candidate = { name: string; route: string; verdict: Trial["verdict"]; checks: Check[]; said: Mark[]; why: string };
export type Ready = Candidate & { call: string; file: string; reads: string };
export type Audition = { question: string; winner: Ready | null; backup: Ready | null; others: Candidate[]; why: string };

export async function audition({ want, kind, known }: Question, ports: Ports, { freeOnly, deadlineMs = 45_000, retryWaitMs }: { freeOnly?: boolean; deadlineMs?: number; retryWaitMs?: number } = {}): Promise<Audition> {
  const question = `${want} of a ${kind}`;
  const stop = new AbortController();
  const merit = new Merit({ ports, signal: stop.signal, ...(freeOnly && { freeOnly }), ...(retryWaitMs !== undefined && { retryWaitMs }) });
  const table = { columns: [{ name: kind, from: 0 }, { name: want, from: 0 }], rows: known.map((pair) => [...pair]) };
  let timer: ReturnType<typeof setTimeout>;
  const late = new Promise<null>((done) => { timer = setTimeout(() => done(null), deadlineMs); });
  const exam = merit.examineColumn(table, 1);
  exam.catch(() => {});
  const result = await Promise.race([exam, late]).finally(() => clearTimeout(timer));
  stop.abort();
  if (!result) return { question, winner: null, backup: null, others: [], why: "The services took too long. Try again." };

  const seen = (t: Trial): Candidate => ({ name: t.name, route: t.route, verdict: t.verdict, checks: t.checks, said: t.marks, why: t.why });
  const ready = (passed: Passed | null): Ready | null => {
    const trial = passed && result.trials.find((t) => t.service === passed.ask.service);
    return trial ? { ...seen(trial), call: callFor(passed), file: fileFor(passed), reads: passed.rules.map(describeRule).join(", or ") } : null;
  };
  const jobs = [result.winner, result.backup].map((p) => p?.ask.service);
  return { question, winner: ready(result.winner), backup: ready(result.backup), others: result.trials.filter((t) => !jobs.includes(t.service)).map(seen), why: result.why };
}
