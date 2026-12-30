import "server-only";
import { randomUUID } from "node:crypto";
import { redis } from "./redis";

/**
 * Produck sets 25 credits aside for each paid call. When the call fails they can
 * stay on hold for a day, and a dozen failures stop every paid call on the account.
 * So after a few failures in a day, visitors' paid calls pause. Free ones carry on.
 */
const FAILED = "merit:failed";
const DAY_MS = 24 * 60 * 60 * 1000;
const MOST = 4;
const WAIT_MS = 1500;

/** True when paid calls should wait. If we can't tell, they wait too. */
export async function paidPaused(): Promise<boolean> {
  if (process.env.NODE_ENV !== "production") return false;
  try {
    return Number(await redis(["ZCOUNT", FAILED, `${Date.now() - DAY_MS}`, "+inf"], WAIT_MS)) >= MOST;
  } catch {
    return true;
  }
}

export async function noteFailure(): Promise<void> {
  if (process.env.NODE_ENV !== "production") return;
  const now = Date.now();
  try {
    await redis(["ZADD", FAILED, `${now}`, `${now}-${randomUUID()}`], WAIT_MS);
    await redis(["ZREMRANGEBYSCORE", FAILED, "-inf", `${now - DAY_MS}`], WAIT_MS);
  } catch (error) {
    console.error("A failed paid call was not counted", error instanceof Error ? error.message : error);
  }
}
