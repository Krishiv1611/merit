import "server-only";
import type { Reply } from "@/lib/reply";
import type { Ask } from "@/lib/types";
import { noteFailure, paidPaused } from "./breaker";
import { askService } from "./find";
import { giveBack, overLimit } from "./limit";
import { recall, remember } from "./memory";
import { ProduckError } from "./produck";

/**
 * Asks a service for a visitor. On our own account this reuses earlier replies and
 * keeps to the limits; on the visitor's key it only asks. Returns a refusal as a Response.
 */
export async function askFor(request: Request, ask: Ask, input: string, key?: string): Promise<Reply | Response> {
  if (key) return askService(ask, input, key);
  const kept = await recall(ask, input);
  if (kept) return kept;
  // One bad run can freeze the whole account for a day, so paid calls on it have to be switched on.
  if (ask.paid && process.env.SHARED_PAID !== "1") return { ok: false, why: "needs your own Produck key", again: false, paused: true, ms: 0 };
  if (ask.paid && (await paidPaused())) return { ok: false, why: "is paused, because several paid calls failed today", again: false, paused: true, ms: 0 };
  const refused = await overLimit(request, ask.paid ? "paid" : "free");
  if (refused) return refused;

  let reply: Reply;
  try {
    reply = await askService(ask, input);
  } catch (error) {
    // It may have reached the service before it got lost, so its credits may be on hold.
    if (ask.paid && error instanceof ProduckError && !["no_key", "bad_key"].includes(error.kind)) await noteFailure();
    throw error;
  }
  if (!ask.paid) return reply;
  if (reply.ok) await remember(ask, input, reply);
  else if (reply.busy) await giveBack(request, "paid");
  else if (reply.stuck) await noteFailure();
  return reply;
}
