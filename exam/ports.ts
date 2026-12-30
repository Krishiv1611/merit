import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { askService, findServices } from "@/server/find";
import { dirname, join } from "node:path";
import type { Reply } from "@/lib/reply";
import type { Ports } from "@/lib/types";

/** Each failed paid call can keep 25 credits on hold for a day, so a live exam stops paying after a few. */
const MOST_FAILURES = 3;
const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Live replies are saved on this computer, so repeating the exam is free. They hold other
 * sites' text, so they stay out of the repository. Without LIVE=1, a reply that was never
 * saved counts as a service that was down, which is what it was.
 */
export function savedPorts(file: string) {
  const saved: Record<string, unknown> = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : {};
  const live = process.env.LIVE === "1";
  const failures = join(dirname(file), "replies-failed.json");
  const recent = (): number[] => (existsSync(failures) ? (JSON.parse(readFileSync(failures, "utf8")) as number[]).filter((t) => t > Date.now() - DAY_MS) : []);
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
    ask: async (ask, input) => {
      const id = `ask ${JSON.stringify(ask.template)} ${input}`;
      if (!live && !(id in saved)) return { ok: false, why: "was down when this was recorded", again: false, ms: 0 };
      if (ask.paid && process.env.FREE === "1") return { ok: false, why: "costs credits, so it needs your own Produck key", again: false, ms: 0 };
      if (ask.paid && !(id in saved) && recent().length >= MOST_FAILURES) return { ok: false, why: "is paused, because several paid calls failed today", again: false, paused: true, ms: 0 };
      const note = () => writeFileSync(failures, JSON.stringify([...recent(), Date.now()]));
      const call = async (): Promise<Reply> => {
        const reply = await askService(ask, input).catch((error) => { if (ask.paid) note(); throw error; });
        if (ask.paid && !reply.ok && reply.stuck) note();
        return reply;
      };
      return once(id, call, (r) => r.ok || !r.again, ask.paid);
    },
  };
  return { ports, counts };
}
