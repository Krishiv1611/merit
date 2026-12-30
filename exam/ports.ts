import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { askService, findServices } from "@/server/find";
import type { Ports } from "@/lib/types";

/**
 * Live replies are saved on this computer, so repeating the exam is free. They hold other
 * sites' text, so they stay out of the repository. Without LIVE=1, a reply that was never
 * saved counts as a service that was down, which is what it was.
 */
export function savedPorts(file: string) {
  const saved: Record<string, unknown> = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : {};
  const live = process.env.LIVE === "1";
  const counts = { free: 0, paid: 0, saved: 0 };
  const once = async <T>(id: string, call: () => Promise<T>, keep: (v: T) => boolean, paid?: boolean): Promise<T> => {
    if (id in saved) { counts.saved++; return saved[id] as T; }
    if (!live) throw new Error(`Not saved: ${id.slice(0, 120)}. Run with LIVE=1 to call it.`);
    if (paid !== undefined) counts[paid ? "paid" : "free"]++;
    const value = await call();
    if (keep(value)) { saved[id] = value; writeFileSync(file, `${JSON.stringify(saved, null, 1)}\n`); }
    return value;
  };
  const ports: Ports = {
    find: (job) => once(`find ${job.purpose} ${job.column} of ${job.from} for ${job.inputs[0]}`, () => findServices(job), () => true),
    ask: async (ask, input) => (!live && !(`ask ${JSON.stringify(ask.template)} ${input}` in saved) ? { ok: false, why: "was down when this was recorded", again: false, ms: 0 } : once(`ask ${JSON.stringify(ask.template)} ${input}`, () => askService(ask, input), (r) => r.ok || !r.again, ask.paid)),
  };
  return { ports, counts };
}
