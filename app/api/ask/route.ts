import { LIMITS } from "@/lib/table";
import type { Ask } from "@/lib/types";
import { askService, isOurs } from "@/server/find";
import { ownKey, problem, text } from "@/server/http";
import { overLimit } from "@/server/limit";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

/** Asks one service about one thing. Only requests that this server planned and signed are accepted. */
export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const ask = body?.ask as Ask | undefined;
  const input = text(body?.input, LIMITS.cell * 2);
  if (!ask?.template || !input || !isOurs(ask)) return Response.json({ error: "Merit didn't plan this request." }, { status: 400 });
  const key = ownKey(request);
  const refused = key ? null : await overLimit(request, ask.paid ? "paid" : "free");
  if (refused) return refused;
  try {
    return Response.json(await askService(ask, input, key));
  } catch (error) {
    return problem(error);
  }
}
