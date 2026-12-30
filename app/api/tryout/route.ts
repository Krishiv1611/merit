import { badJob, closedInProduction, readJob, streamEvents } from "@/lib/http";
import { runTryout } from "@/lib/tryout";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(request: Request) {
  const closed = closedInProduction();
  if (closed) return closed;
  const job = await readJob(request);
  return job ? streamEvents(runTryout(job)) : badJob();
}
