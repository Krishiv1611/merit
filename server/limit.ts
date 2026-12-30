import "server-only";
import { createHash } from "node:crypto";

/**
 * What the public may use. "paid" calls go to services on Produck's shared
 * accounts and cost credits; "free" ones only need protecting from floods.
 */
const LIMITS = {
  paid: { total: Number(process.env.PUBLIC_CALL_BUDGET ?? 80), visitor: 14 },
  free: { total: 20_000, visitor: 300 },
  suggest: { total: 40, visitor: 4 },
} as const;
export type Use = keyof typeof LIMITS;

const REFUSED = {
  off: "Live runs are switched off right now. Add your own Produck key to run this.",
  total: "Merit has used up its shared runs. Add your own free Produck key to keep going.",
  visitor: "That's today's limit for one visitor. Add your own free Produck key to keep going.",
} as const;

/** Checks both limits and counts the use in one step, so two visitors can't slip past together. "suggest" counts per day. */
const RESERVE = `
if tonumber(redis.call('GET', KEYS[1]) or '0') + 1 > tonumber(ARGV[1]) then return 'total' end
if tonumber(redis.call('GET', KEYS[2]) or '0') + 1 > tonumber(ARGV[2]) then return 'visitor' end
redis.call('INCR', KEYS[1])
if ARGV[3] == '1' then redis.call('EXPIRE', KEYS[1], 86400) end
redis.call('INCR', KEYS[2])
redis.call('EXPIRE', KEYS[2], 86400)
return 'ok'`;

const refuse = (why: keyof typeof REFUSED, status: number) => Response.json({ error: REFUSED[why], why }, { status });

/** Returns null when the call may go ahead. No limit while developing. If the counter fails, the answer is no. */
export async function overLimit(request: Request, use: Use): Promise<Response | null> {
  if (process.env.NODE_ENV !== "production") return null;
  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  const { total, visitor } = LIMITS[use];
  if (!url || !token || !Number.isFinite(total)) return refuse("off", 503);

  // Vercel sets this header itself. Only a salted hash is stored, never the address.
  const address = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  const who = createHash("sha256").update(`${token}:${address}`).digest("hex").slice(0, 24);
  try {
    const response = await fetch(url, {
      method: "POST",
      cache: "no-store",
      signal: AbortSignal.timeout(4000),
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify(["EVAL", RESERVE, "2", `merit:${use}`, `merit:${use}:${who}`, `${total}`, `${visitor}`, use === "paid" ? "0" : "1"]),
    });
    const { result } = await response.json();
    if (result === "ok") return null;
    if (result === "total" || result === "visitor") return refuse(result, 429);
  } catch (error) {
    console.error("Usage counter failed", error instanceof Error ? error.message : error);
  }
  return refuse("off", 503);
}
