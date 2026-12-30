import "server-only";
import { createHash } from "node:crypto";

/** Service calls set aside for each kind of run. A try-out asks three services; a takeout usually asks one. */
export const COST = { tryout: 3, takeout: 1 } as const;

/** All public live runs together, ever. About 1.6 Produck credits per call, so 90 is roughly 150 credits. */
const TOTAL_CALLS = Number(process.env.PUBLIC_CALL_BUDGET ?? 90);
/** Each visitor, per day: about two try-outs and two takeouts. */
const VISITOR_CALLS = 8;

const REFUSED = {
  off: "Live runs are switched off right now. The three sample companies still work.",
  total: "Merit has used up its live runs. The three sample companies still work.",
  visitor: "That's all your live runs for today. The three sample companies still work.",
} as const;

/** Checks both limits and counts the run in one step, so two visitors can't slip past together. */
const RESERVE = `
local n = tonumber(ARGV[1])
if tonumber(redis.call('GET', KEYS[1]) or '0') + n > tonumber(ARGV[2]) then return 'total' end
if tonumber(redis.call('GET', KEYS[2]) or '0') + n > tonumber(ARGV[3]) then return 'visitor' end
redis.call('INCRBY', KEYS[1], n)
redis.call('INCRBY', KEYS[2], n)
redis.call('EXPIRE', KEYS[2], 86400)
return 'ok'`;

const refuse = (why: keyof typeof REFUSED, status: number) => Response.json({ error: REFUSED[why], why }, { status });

/** Returns null when the run may go ahead. Outside production there is no limit. If the counter fails, the answer is no. */
export async function overLimit(request: Request, run: keyof typeof COST): Promise<Response | null> {
  if (process.env.NODE_ENV !== "production") return null;

  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token || !Number.isFinite(TOTAL_CALLS)) return refuse("off", 503);

  // Vercel sets this header itself. Only a salted hash is stored, never the address.
  const address = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  const visitor = createHash("sha256").update(`${token}:${address}`).digest("hex").slice(0, 24);
  try {
    const response = await fetch(url, {
      method: "POST",
      cache: "no-store",
      signal: AbortSignal.timeout(4000),
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify(["EVAL", RESERVE, "2", "merit:calls", `merit:visitor:${visitor}`, `${COST[run]}`, `${TOTAL_CALLS}`, `${VISITOR_CALLS}`]),
    });
    const { result } = await response.json();
    if (result === "ok") return null;
    if (result === "total" || result === "visitor") return refuse(result, 429);
  } catch (error) {
    console.error("Usage counter failed", error instanceof Error ? error.message : error);
  }
  return refuse("off", 503);
}
