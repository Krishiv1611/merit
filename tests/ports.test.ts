import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { savedPorts } from "../exam/ports";
import type { Ask } from "../lib/types";

const askService = vi.hoisted(() => vi.fn());
vi.mock("../server/find", () => ({ askService, findServices: vi.fn() }));

let folder: string;
beforeEach(() => { folder = mkdtempSync(join(tmpdir(), "merit-")); vi.stubEnv("LIVE", "1"); askService.mockReset(); });
afterEach(() => { rmSync(folder, { recursive: true }); vi.unstubAllEnvs(); });
const ask = (paid: boolean): Ask => ({ service: "a", name: "A", paid, sig: "", template: { route_id: "a" } });

it("stops a live exam's paid calls after three failures, even in the next run", async () => {
  askService.mockResolvedValue({ ok: false, why: "answered 502", again: true, stuck: true, ms: 1 });
  const first = savedPorts(join(folder, "one.json")).ports;
  for (const n of [1, 2]) await first.ask(ask(true), `x${n}`);
  const second = savedPorts(join(folder, "two.json")).ports;
  await second.ask(ask(true), "x3");
  expect(await second.ask(ask(true), "x4")).toMatchObject({ ok: false, paused: true });
  expect(askService).toHaveBeenCalledTimes(3);
  await second.ask(ask(false), "x5");
  expect(askService).toHaveBeenCalledTimes(4);
});
