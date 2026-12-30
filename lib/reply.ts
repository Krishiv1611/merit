import { leaves } from "./learn";
import { mentions, plain } from "./value";

/** What Produck returns for one routed call. The outer HTTP status can say 200 while the service itself failed. */
export type Raw = { status?: number; body?: unknown; body_truncated?: boolean; error?: string; errors?: unknown };
export type Reply = { ok: true; body: unknown; note?: string; /** When this reply was first given, if it is being reused. */ from?: string; ms: number } | { ok: false; why: string; again: boolean; busy?: true; ms: number };

const ENDING = /[\s,]+(inc|ltd|llc|pvt|plc|gmbh|corp|limited|co|sa|ag|bv)\.?$/i;
/** Scripts that don't put spaces between words. */
const UNSPACED = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}]/u;

/**
 * Whether anything in a reply names the thing that was asked about. A search
 * can answer with great confidence from pages about something else.
 */
export function onTopic(body: unknown, input: string): boolean {
  let name = input.trim();
  while (ENDING.test(name)) name = name.replace(ENDING, "");
  const texts = [...leaves(body)].flatMap(([path, v]) => (typeof v === "string" && !path.includes("answer") ? [v] : []));
  const parts = name.split(",").map((p) => p.trim()).filter(Boolean);
  return parts.every((part) => texts.some((t) => mentions(t, part) || (UNSPACED.test(part) && plain(t).includes(plain(part)))));
}

/** `again` marks failures that a slower second try can fix. `busy` marks Produck turning down a paid service. */
export function understand(raw: Raw | null | undefined, ms: number): Reply {
  const fail = (why: string, again: boolean): Reply => ({ ok: false, why, again, ms });
  if (!raw) return fail("sent nothing back", true);
  if (raw.error === "unauthenticated_access" || raw.status === 401) return fail("needs an account", false);
  // Produck says this when credits run out, but also for minutes at a time with plenty left. We can't tell which.
  if (raw.error === "out_of_credits") return { ...fail("was refused by Produck, which is busy or out of credits", true), busy: true } as Reply;
  if (raw.error === "preflight_failed") return fail("did not accept what we sent", false);
  if (raw.error) return fail(String(raw.error).slice(0, 80), true);
  if (raw.status === 429) return fail("asked us to slow down", true);
  if (raw.status !== 200) return fail(`answered ${raw.status ?? "nothing"}`, (raw.status ?? 500) >= 500);
  if (raw.body_truncated || typeof raw.body === "string") return fail("sent a reply that was cut off", false);
  return { ok: true, body: raw.body, ms };
}
