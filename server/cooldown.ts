import "server-only";
import { redis } from "./redis";

/**
 * A free service that says "wait" means everyone on our address, not one visitor.
 * So its wait is shared. When we can't tell, the call goes out.
 */
const id = (service: string) => `merit:wait:${service}`;
const WAIT_MS = 1500;

/** Seconds until this service may be asked again. */
export async function coolingFor(service: string): Promise<number> {
  try {
    const until = Number(await redis(["GET", id(service)], WAIT_MS));
    return until > Date.now() ? Math.ceil((until - Date.now()) / 1000) : 0;
  } catch {
    return 0;
  }
}

export async function coolDown(service: string, seconds: number): Promise<void> {
  await redis(["SET", id(service), `${Date.now() + seconds * 1000}`, "EX", `${Math.ceil(seconds)}`], WAIT_MS).catch(() => {});
}
