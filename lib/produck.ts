import "server-only";

const ENDPOINT = "https://agentic.tryproduck.com/mcp";

/** Produck stops a single run at 15 s, so we wait slightly longer than that. */
const REQUEST_TIMEOUT_MS = 20_000;

export class ProduckError extends Error {
  constructor(
    readonly kind: "no_key" | "bad_key" | "timeout" | "unreachable" | "run_failed",
    message: string,
  ) {
    super(message);
    this.name = "ProduckError";
  }
}

type Tool = "search" | "execute";

/** Calls one of Produck's two MCP tools with a JavaScript function and returns its result. */
export async function runOnProduck<T>(tool: Tool, code: string): Promise<T> {
  const key = process.env.PRODUCK_API_KEY;
  if (!key) throw new ProduckError("no_key", "PRODUCK_API_KEY is not set on the server.");

  let response: Response;
  try {
    response = await fetch(ENDPOINT, {
      method: "POST",
      cache: "no-store",
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      headers: {
        authorization: `Bearer ${key}`,
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: { name: tool, arguments: { code } },
      }),
    });
  } catch (error) {
    const timedOut = error instanceof Error && error.name === "TimeoutError";
    throw new ProduckError(timedOut ? "timeout" : "unreachable", timedOut ? "Produck did not answer in time." : "Could not reach Produck.");
  }

  const payload = await response.json().catch(() => null);
  if (response.status === 401 && payload?.error === "unauthorized") {
    throw new ProduckError("bad_key", "Produck rejected the API key.");
  }
  const run = payload?.result?.structuredContent;
  if (!response.ok || !run) {
    throw new ProduckError("run_failed", payload?.error?.message ?? `Produck answered HTTP ${response.status}.`);
  }
  if (run.error) {
    const timedOut = /timeout|aborted/i.test(String(run.error));
    throw new ProduckError(timedOut ? "timeout" : "run_failed", String(run.error));
  }
  return run.result as T;
}
