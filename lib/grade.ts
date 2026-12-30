/** What Produck returns for one routed call. The outer HTTP status is not trustworthy on its own. */
export type CallResult = {
  status?: number;
  body?: unknown;
  body_truncated?: boolean;
  error?: string;
  errors?: unknown;
};

export type Verdict = "right" | "wrong" | "unavailable" | "needs_account";

export type Grade = { verdict: Verdict; answer: string | null; reason: string };

/** Finds why a call did not produce a usable body, or null when it did. */
export function failureOf(result: CallResult): { verdict: "unavailable" | "needs_account"; reason: string } | null {
  if (result.error === "unauthenticated_access" || result.status === 401) {
    return { verdict: "needs_account", reason: "needs an account" };
  }
  if (result.error) return { verdict: "unavailable", reason: result.error };
  if (result.status !== 200) {
    const inner = (result.body as { error?: unknown } | null | undefined)?.error;
    const detail = typeof inner === "string" ? ` (${inner})` : "";
    return { verdict: "unavailable", reason: `service answered ${result.status ?? "nothing"}${detail}` };
  }
  // Bodies over 50,000 characters arrive as a cut-off string instead of data.
  if (result.body_truncated || typeof result.body === "string") {
    return { verdict: "unavailable", reason: "answer was cut off" };
  }
  return null;
}

/** "https://www.Postman.com/about" -> "postman.com". Returns null when there is no host. */
export function hostOf(value: string): string | null {
  const text = value.trim().toLowerCase();
  if (!text) return null;
  try {
    const host = new URL(/^[a-z][a-z0-9+.-]*:\/\//.test(text) ? text : `https://${text}`).hostname.replace(/^www\./, "");
    return host.includes(".") ? host : null;
  } catch {
    return null;
  }
}

/** True for the same site or a subdomain of it. "notpostman.com" does not match "postman.com". */
export function sameSite(answer: string, expected: string): boolean {
  const a = hostOf(answer);
  const e = hostOf(expected);
  return a !== null && e !== null && (a === e || a.endsWith(`.${e}`));
}

export function gradeWebsite(result: CallResult, extract: (body: unknown) => string | null, expected: string): Grade {
  const failure = failureOf(result);
  if (failure) return { ...failure, answer: null };
  const raw = extract(result.body);
  const answer = raw ? hostOf(raw) : null;
  if (!answer) return { verdict: "wrong", answer: null, reason: "gave no website" };
  return sameSite(answer, expected)
    ? { verdict: "right", answer, reason: "matches your answer" }
    : { verdict: "wrong", answer, reason: `said ${answer}` };
}
