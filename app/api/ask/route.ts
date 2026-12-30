import { LIMITS } from "@/lib/table";
import type { Ask } from "@/lib/types";
import { askService, isOurs } from "@/server/find";
import { ownKey, problem, text } from "@/server/http";
import { giveBack, overLimit } from "@/server/limit";
import { recall, remember } from "@/server/memory";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

/** Asks one service about one thing. Only requests that this server planned and signed are accepted. */
export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const ask = body?.ask as Ask | undefined;
  const input = text(body?.input, LIMITS.cell * 2);
  if (!ask?.template || !input || !isOurs(ask)) return Response.json({ error: "Merit didn't plan this request." }, { status: 400 });
  const key = ownKey(request);
  const kept = key ? null : await recall(ask, input);
  if (kept) return Response.json(kept);
  const refused = key ? null : await overLimit(request, ask.paid ? "paid" : "free");
  if (refused) return refused;
  try {
    const reply = await askService(ask, input, key);
    if (!key) await (!reply.ok && reply.busy ? giveBack(request, "paid") : remember(ask, input, reply));
    return Response.json(reply);
  } catch (error) {
    return problem(error);
  }
}
