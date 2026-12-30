import type { Grade } from "./grade";

export type Outcome = "tries_out" | "needs_account" | "not_for_this_job" | "bench" | "taken_out";

export type Candidate = { id: string; name: string; category: string; routes: string[]; outcome: Outcome };

export type Attempt = Grade & {
  service: string;
  name: string;
  routeId: string;
  request: Record<string, unknown>;
  /** The service's own status, which can differ from Produck's outer 200. */
  status: number | string;
  ms: number;
  tries: number;
};

/** One line of the stream the screen reads. */
export type RunEvent =
  | { type: "search"; searches: string[]; candidates: Candidate[]; ms: number }
  | { type: "attempt"; attempt: Attempt }
  | { type: "done"; winner: string | null; backup: string | null; accountProblem: boolean; ms: number }
  | { type: "error"; message: string };
