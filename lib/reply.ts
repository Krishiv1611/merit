/** What Produck returns for one routed call. The outer HTTP status can say 200 while the service itself failed. */
export type Raw = { status?: number; body?: unknown; body_truncated?: boolean; error?: string; errors?: unknown };
export type Reply = { ok: true; body: unknown; ms: number } | { ok: false; why: string; again: boolean; busy?: true; ms: number };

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
