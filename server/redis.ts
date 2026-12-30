import "server-only";

/** Sends one command to Upstash over plain HTTP. Throws when it isn't set up or doesn't answer. */
export async function redis(command: string[], waitMs = 4000): Promise<unknown> {
  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) throw new Error("Redis is not set up.");
  const response = await fetch(url, {
    method: "POST",
    cache: "no-store",
    signal: AbortSignal.timeout(waitMs),
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
    body: JSON.stringify(command),
  });
  const { result, error } = await response.json();
  if (!response.ok || error) throw new Error(`Redis answered ${response.status}.`);
  return result;
}
