import { leaves } from "./learn";
import { mentions, plain } from "./value";

/** What Produck returns for one routed call. The outer HTTP status can say 200 while the service itself failed. */
export type Raw = { status?: number; body?: unknown; body_truncated?: boolean; error?: string; errors?: unknown; note?: string; /** Seconds the service asks us to wait. */ wait?: number };
export type Reply = { ok: true; body: unknown; note?: string; /** When this reply was first given, if it is being reused. */ from?: string; ms: number } | { ok: false; why: string; again: boolean; busy?: true; stuck?: true; paused?: true; wait?: number; ms: number };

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

export const waitText = (seconds: number) => (seconds < 120 ? `${seconds} s` : seconds < 7200 ? `${Math.round(seconds / 60)} min` : `${Math.round(seconds / 3600)} h`);

/** `again` marks failures that a slower second try can fix. `busy` marks Produck turning down
 * a paid service. `stuck` marks a call that went out and failed: for a paid one, Produck may keep credits on hold for a
 * day, so it must not be repeated. `paused` marks our own server holding paid calls back. */
export function understand(raw: Raw | null | undefined, ms: number): Reply {
  const fail = (why: string, again: boolean): Reply => ({ ok: false, why, again, ms });
  const failed = (why: string, again: boolean): Reply => ({ ok: false, why, again, stuck: true, ms });
  if (!raw) return failed("sent nothing back", true);
  if (raw.error === "unauthenticated_access" || raw.status === 401) return fail("needs an account", false);
  // Credits are used up, or on hold for calls that are running or that failed. Produck's balance page doesn't show holds.
  if (raw.error === "out_of_credits") return { ...fail("was refused by Produck, because credits are used up or on hold", true), busy: true } as Reply;
  if (raw.error === "preflight_failed") return fail("did not accept what we sent", false);
  if (raw.error) return failed(String(raw.error).slice(0, 80), true);
  if (raw.status === 429) return raw.wait ? { ok: false, why: `asked us to wait ${waitText(raw.wait)}`, again: true, stuck: true, wait: raw.wait, ms } : { ok: false, why: "asked us to slow down", again: true, stuck: true, wait: 5, ms };
  if (raw.status !== 200) return failed(`answered ${raw.status ?? "nothing"}`, (raw.status ?? 500) >= 500);
  if (raw.body_truncated || typeof raw.body === "string") return fail("sent a reply that was cut off", false);
  return { ok: true, body: raw.body, ...(raw.note && { note: raw.note }), ms };
}
