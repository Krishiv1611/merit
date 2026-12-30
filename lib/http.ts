import "server-only";
import { hostOf } from "./grade";
import { ProduckError } from "./produck";
import type { RunEvent } from "./types";

/** Live runs spend credits and have no usage cap yet, so they stay off in production. */
export function closedInProduction(): Response | null {
  return process.env.NODE_ENV === "production"
    ? Response.json({ error: "Live runs are not open to the public yet." }, { status: 503 })
    : null;
}

export async function readJob(request: Request) {
  const input = await request.json().catch(() => null);
  const company = typeof input?.company === "string" ? input.company.trim() : "";
  const expected = typeof input?.website === "string" ? hostOf(input.website) : null;
  if (!company || company.length > 80 || !expected) return null;
  const id = (value: unknown) => (typeof value === "string" && /^[a-z0-9-]{1,40}$/.test(value) ? value : null);
  return { company, expected, takenOut: id(input.takenOut), backup: id(input.backup) };
}

export const badJob = () => Response.json({ error: "Enter a company name and its website, like linear.app." }, { status: 400 });

/** Sends each event as one line of JSON as soon as it happens. */
export function streamEvents(events: AsyncGenerator<RunEvent>): Response {
  const encoder = new TextEncoder();
  const line = (event: RunEvent) => encoder.encode(`${JSON.stringify(event)}\n`);
  const body = new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        const { value, done } = await events.next();
        if (done) controller.close();
        else controller.enqueue(line(value));
      } catch (error) {
        if (!(error instanceof ProduckError)) console.error(error);
        const message = error instanceof ProduckError ? error.message : "Something went wrong on our side.";
        controller.enqueue(line({ type: "error", message }));
        controller.close();
      }
    },
    async cancel() {
      await events.return(undefined);
    },
  });
  return new Response(body, { headers: { "content-type": "application/x-ndjson; charset=utf-8", "cache-control": "no-store" } });
}
