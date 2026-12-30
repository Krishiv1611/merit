import { Stopped } from "./stopped";
import type { Reply } from "./reply";
import type { Ports, Service } from "./types";

/** Talks to our own server. `ownKey` is read on every call, so a key added later is used at once. */
export function serverPorts(ownKey: () => string): Ports {
  const post = async <T>(url: string, body: unknown, signal?: AbortSignal): Promise<T> => {
    const key = ownKey();
    let response: Response;
    try {
      response = await fetch(url, { method: "POST", signal, headers: { "content-type": "application/json", ...(key && { "x-produck-key": key }) }, body: JSON.stringify(body) });
    } catch (error) {
      if (signal?.aborted) throw error;
      throw new Stopped(navigator.onLine ? "Merit can't be reached right now. Your list is safe." : "You're offline. Your list is safe.");
    }
    const reply = await response.json().catch(() => null);
    if (response.ok) return reply as T;
    throw Object.assign(new Stopped(reply?.error ?? "Merit didn't answer. Try again."), { why: reply?.why, status: response.status });
  };
  return {
    find: (job, signal) => post<Service[]>("/api/find", job, signal),
    ask: async (ask, input, signal) => {
      const started = Date.now();
      try {
        return await post<Reply>("/api/ask", { ask, input }, signal);
      } catch (error) {
        // One slow call is one service's problem. A limit or a bad key stops everything.
        const why = (error as { why?: string }).why;
        if (why === "timeout" || why === "run_failed") return { ok: false, why: "took too long", again: true, stuck: true, ms: Date.now() - started };
        throw error;
      }
    },
  };
}

export async function fetchSuggestions(columns: string[], things: string[]): Promise<string[][]> {
  const response = await fetch("/api/suggest", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ columns, things }) });
  const reply = await response.json().catch(() => null);
  if (!response.ok) throw new Error(reply?.error ?? "No suggestions right now. Type three answers you know.");
  return reply.answers;
}
