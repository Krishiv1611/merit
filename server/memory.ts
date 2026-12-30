import "server-only";
import { createHash } from "node:crypto";
import type { Reply } from "@/lib/reply";
import type { Ask } from "@/lib/types";
import { redis } from "./redis";

/**
 * Many visitors ask the same thing first. A paid search is kept for a day so
 * that asking again costs nothing. A looked-up value, such as a price, can move,
 * so it is kept for ten minutes. Calls on a visitor's own key never come here.
 */
const keepFor = (ask: Ask) => (ask.template.body ? "86400" : "600");
const MOST = 100_000;
const WAIT_MS = 1500;

const idOf = (ask: Ask, input: string) => `merit:reply:${createHash("sha256").update(JSON.stringify([ask.template, input])).digest("hex")}`;
const ready = () => !!process.env.UPSTASH_REDIS_REST_URL;

export async function recall(ask: Ask, input: string): Promise<Reply | null> {
  if (!ask.paid || !ready()) return null;
  try {
    const kept = await redis(["GET", idOf(ask, input)], WAIT_MS);
    return typeof kept === "string" ? (JSON.parse(kept) as Reply) : null;
  } catch {
    return null;
  }
}

export async function remember(ask: Ask, input: string, reply: Reply): Promise<void> {
  if (!ask.paid || !reply.ok || !ready()) return;
  const text = JSON.stringify({ ...reply, from: new Date().toISOString() });
  if (text.length > MOST) return;
  // Losing this only means paying once more.
  await redis(["SET", idOf(ask, input), text, "EX", keepFor(ask)], WAIT_MS).catch(() => {});
}
