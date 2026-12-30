import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { suggestAnswers } from "../server/suggest";

const says = (content: string) => Response.json({ choices: [{ message: { content } }] });
beforeEach(() => void vi.stubEnv("OPENROUTER_API_KEY", "test-key"));
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

it("moves to another model when one is busy or answers badly", async () => {
  const replies = [new Response("{}", { status: 429 }), says("Sorry, I can't."), says('Here: [["Norway"],["Peru"]]')];
  const asked: string[] = [];
  vi.stubGlobal("fetch", vi.fn(async (_: string, init: RequestInit) => { asked.push(JSON.parse(String(init.body)).model); return replies[asked.length - 1]!; }));
  expect(await suggestAnswers(["Country"], ["Oslo", "Lima"])).toEqual([["Norway"], ["Peru"]]);
  expect(new Set(asked).size).toBe(3);
  // Models from different makers are rarely all busy at once.
  expect(new Set(asked.map((m) => m.split("/")[0])).size).toBeGreaterThan(1);
});
it("gives up quietly when every model is busy", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 429 })));
  expect(await suggestAnswers(["Country"], ["Oslo"])).toBeNull();
});
