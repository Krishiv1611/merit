import { LIMITS } from "@/lib/table";
import type { Ask } from "@/lib/types";
import { isOurs } from "@/server/find";
import { ownKey, problem, text } from "@/server/http";
import { askFor } from "@/server/run";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

/** Asks one service about one thing. Only requests that this server planned and signed are accepted. */
export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const ask = body?.ask as Ask | undefined;
  const input = text(body?.input, LIMITS.cell * 2);
  if (!ask?.template || !input || !isOurs(ask)) return Response.json({ error: "Merit didn't plan this request." }, { status: 400 });
  try {
    const reply = await askFor(request, ask, input, ownKey(request));
    return reply instanceof Response ? reply : Response.json(reply);
  } catch (error) {
    return problem(error);
  }
}
