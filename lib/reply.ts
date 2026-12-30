/** What Produck returns for one routed call. The outer HTTP status can say 200 while the service itself failed. */
export type Raw = { status?: number; body?: unknown; body_truncated?: boolean; error?: string; errors?: unknown };
export type Reply = { ok: true; body: unknown; ms: number } | { ok: false; why: string; again: boolean; ms: number };

/** `again` marks failures that a slower second try can fix. */
export function understand(raw: Raw | null | undefined, ms: number): Reply {
  const fail = (why: string, again: boolean): Reply => ({ ok: false, why, again, ms });
  if (!raw) return fail("sent nothing back", true);
  if (raw.error === "unauthenticated_access" || raw.status === 401) return fail("needs an account", false);
  // Seen when several calls run at once, even with credits left, so it is worth one slower try.
  if (raw.error === "out_of_credits") return fail("Produck said the account is out of credits", true);
  if (raw.error === "preflight_failed") return fail("did not accept what we sent", false);
  if (raw.error) return fail(String(raw.error).slice(0, 80), true);
  if (raw.status === 429) return fail("asked us to slow down", true);
  if (raw.status !== 200) return fail(`answered ${raw.status ?? "nothing"}`, (raw.status ?? 500) >= 500);
  if (raw.body_truncated || typeof raw.body === "string") return fail("sent a reply that was cut off", false);
  return { ok: true, body: raw.body, ms };
}
