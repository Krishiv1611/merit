import { describe, expect, it } from "vitest";
import saved from "../data/saved-runs.json";

describe("saved runs", () => {
  it.each(saved)("$company has a winner, and a different service finishes after the takeout", (run) => {
    const end = run.tryout.at(-1) as { type: string; winner: string };
    const after = run.takeout.at(-1) as { type: string; winner: string };
    expect([end.type, after.type]).toEqual(["done", "done"]);
    expect(end.winner).toBeTruthy();
    expect(after.winner).toBeTruthy();
    expect(after.winner).not.toBe(end.winner);
    expect(Number.isNaN(Date.parse(run.recordedAt))).toBe(false);
  });
});
