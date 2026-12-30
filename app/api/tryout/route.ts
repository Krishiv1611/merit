import { badJob, readJob, streamEvents } from "@/lib/http";
import { overLimit } from "@/lib/limit";
import { runTryout } from "@/lib/tryout";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(request: Request) {
  const job = await readJob(request);
  if (!job) return badJob();
  return (await overLimit(request, "tryout")) ?? streamEvents(runTryout(job));
}
