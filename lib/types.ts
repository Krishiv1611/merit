import type { Reply } from "./reply";
import type { Template } from "./plan";
import type { Check, Mark, Rule } from "./learn";
import type { Place } from "./evidence";
import type { Kind } from "./value";

/** One way to ask one service. The server signs it, so only routes it planned itself can be called. */
export type Ask = { service: string; name: string; paid: boolean; template: Template; sig: string };
export type Service = { id: string; name: string; asks: Ask[]; passedOver?: string; /** Found for the question itself, not by a general search. */ fits?: boolean };
export type FindJob = { purpose: "answer" | "confirm"; column: string; from: string; inputs: string[] };

/** The two things the outside world does for us. The app, the agent endpoint and the tests each supply their own. */
export type Ports = {
  find(job: FindJob, signal?: AbortSignal): Promise<Service[]>;
  ask(ask: Ask, input: string, signal?: AbortSignal): Promise<Reply>;
};

export type Trial = {
  service: string;
  name: string;
  route: string;
  verdict: "passed" | "wrong" | "unproven" | "unavailable";
  why: string;
  marks: Mark[];
  /** Each known row, answered by a rule learned from the others. */
  checks: Check[];
  /** Rows it got right without having learned from them. */
  proven: number;
  ms: number;
};
export type Passed = { ask: Ask; rules: Rule[]; proven: number; ms: number; /** The question it passed for: the `want` of an `of`, answered as this kind of value. */ want: string; of: string; gives: Kind };
export type Confirmer = { ask: Ask; place: Place };
export type ColumnResult = { searches: string[]; services: Service[]; trials: Trial[]; winner: Passed | null; backup: Passed | null; why: string;
  /** Sources that may back an answer up: each gave the known answer for every exam row, in this place of its reply. */
  confirm?: Confirmer[];
};

export type Source = { service: string; name: string; sent: Template; words: string; where: string; ms: number; from?: string; /** The page it was read from, when the reply names one. */ page?: string };
export type Cell = {
  value: string;
  /** confirmed: two sources. single: one. doubted: another source, or the name itself, speaks against it. */
  state: "confirmed" | "single" | "doubted" | "blank";
  why: string;
  source: Source | null;
  check: (Omit<Source, "where"> & { agrees: boolean; answer: string | null; meanings?: true }) | null;
  /** What a service said that this row's own source contradicts. Never shown as the answer. */
  rejected?: string;
};

export type LogLine = { at: number; kind: "search" | "call"; what: string; service?: string; ok: boolean; note: string; ms: number; paid?: boolean };
