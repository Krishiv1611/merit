import "server-only";
import { waitText, type Reply } from "@/lib/reply";
import type { Ask } from "@/lib/types";
import { noteFailure, paidPaused } from "./breaker";
import { coolDown, coolingFor } from "./cooldown";
import { askService } from "./find";
import { giveBack, overLimit } from "./limit";
import { recall, remember, shareTurn } from "./memory";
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
  const wait = ask.paid ? 0 : await coolingFor(ask.service);
  if (wait) return { ok: false, why: `asked us to wait ${waitText(wait)}`, again: true, wait, ms: 0 };
  const turn = await shareTurn(ask, input);
  if (turn.kept) return turn.kept;
  try {
    const refused = await overLimit(request, ask.paid ? "paid" : "free");
    if (refused) return refused;
    const reply = await askService(ask, input).catch(async (error) => {
      // It may have reached the service before it got lost, so its credits may be on hold.
      if (ask.paid && error instanceof ProduckError && !["no_key", "bad_key"].includes(error.kind)) await noteFailure();
      throw error;
    });
    if (reply.ok) await remember(ask, input, reply);
    else if (reply.wait) await coolDown(ask.service, reply.wait);
    else if (ask.paid && reply.busy) await giveBack(request, "paid");
    if (ask.paid && !reply.ok && reply.stuck) await noteFailure();
    return reply;
  } finally {
    await turn.done();
  }
}
