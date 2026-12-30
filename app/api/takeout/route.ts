import { badJob, readJob, streamEvents } from "@/lib/http";
import { overLimit } from "@/lib/limit";
import { runTakeout } from "@/lib/tryout";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(request: Request) {
  const job = await readJob(request);
  if (!job?.takenOut) return badJob();
  return (await overLimit(request, "takeout")) ?? streamEvents(runTakeout({ ...job, takenOut: job.takenOut }));
}
