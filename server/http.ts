import "server-only";
import { ProduckError } from "./produck";

/** A visitor's own Produck key, used for this request only. It is never stored or logged. */
export const ownKey = (request: Request): string | undefined => {
  const key = request.headers.get("x-produck-key")?.trim();
  return key && /^[\w-]{10,200}$/.test(key) ? key : undefined;
};

export const text = (v: unknown, max: number): string => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");

const SAID: Record<ProduckError["kind"], [string, number]> = {
  no_key: ["Merit isn't connected to Produck.", 503],
  bad_key: ["Produck didn't accept that key.", 401],
  timeout: ["Produck took too long to answer. Try again.", 504],
  unreachable: ["Produck can't be reached right now.", 503],
  run_failed: ["Produck couldn't run this. Try again.", 502],
};

export function problem(error: unknown): Response {
  if (error instanceof ProduckError) {
    const [message, status] = SAID[error.kind];
    return Response.json({ error: message, why: error.kind }, { status });
  }
  console.error(error);
  return Response.json({ error: "Something went wrong on our side.", why: "bug" }, { status: 500 });
}
