import "server-only";
import { createHash } from "node:crypto";
import type { Reply } from "@/lib/reply";
import { isPage } from "@/lib/plan";
import type { Ask } from "@/lib/types";
import { redis } from "./redis";

/**
 * Many visitors ask the same thing first. A page or a paid search is kept for a
 * day, so that asking again costs nothing and tires nobody. A looked-up value,
 * such as a price, can move, so a paid one is kept for ten minutes and a free one
 * not at all. Calls on a visitor's own key never come here.
 */
const keeps = (ask: Ask) => ask.paid || isPage(ask.template);
const keepFor = (ask: Ask) => (ask.template.body || isPage(ask.template) ? "86400" : "600");
const MOST = 100_000;
const WAIT_MS = 1500;

const idOf = (ask: Ask, input: string) => `merit:reply:${createHash("sha256").update(JSON.stringify([ask.template, input])).digest("hex")}`;
const ready = () => !!process.env.UPSTASH_REDIS_REST_URL;

export async function recall(ask: Ask, input: string): Promise<Reply | null> {
  if (!keeps(ask) || !ready()) return null;
  try {
    const kept = await redis(["GET", idOf(ask, input)], WAIT_MS);
    return typeof kept === "string" ? (JSON.parse(kept) as Reply) : null;
  } catch {
    return null;
  }
}

export async function remember(ask: Ask, input: string, reply: Reply): Promise<void> {
  if (!keeps(ask) || !reply.ok || !ready()) return;
  const text = JSON.stringify({ ...reply, from: new Date().toISOString() });
  if (text.length > MOST) return;
  // Losing this only means paying once more.
  await redis(["SET", idOf(ask, input), text, "EX", keepFor(ask)], WAIT_MS).catch(() => {});
}

const LOCK_S = "10";
const TURN_MS = 5000;

/** Lets one request fetch a page while the others wait for its answer. Null means: ask yourself, then call `done`. */
export async function shareTurn(ask: Ask, input: string): Promise<{ kept: Reply | null; done: () => Promise<void> }> {
  const nothing = { kept: null, done: async () => {} };
  if (!isPage(ask.template) || !ready()) return nothing;
  const lock = idOf(ask, input).replace("merit:reply:", "merit:turn:");
  try {
    if (await redis(["SET", lock, "1", "NX", "EX", LOCK_S], WAIT_MS)) return { kept: null, done: async () => { await redis(["DEL", lock], WAIT_MS).catch(() => {}); } };
  } catch {
    return nothing;
  }
  for (const end = Date.now() + TURN_MS; Date.now() < end; ) {
    await new Promise((done) => setTimeout(done, 250));
    const kept = await recall(ask, input);
    if (kept) return { kept, done: async () => {} };
  }
  return nothing;
}
