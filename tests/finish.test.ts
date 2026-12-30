import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const { finish } = await import("../lib/tryout");
type Attempt = Parameters<typeof finish>[0][number];

const attempt = (service: string, verdict: Attempt["verdict"], ms: number, reason = ""): Attempt => ({
  service, name: service, routeId: `${service}:get:/x`, request: {}, status: 200, ms, tries: 1, verdict, answer: null, reason,
});

describe("finish", () => {
  it("picks the fastest right service, with the next right one as backup", () => {
    expect(finish([attempt("slow", "right", 900), attempt("wrong", "wrong", 10), attempt("fast", "right", 200)], 0)).toMatchObject({ winner: "fast", backup: "slow" });
  });
  it("never picks a winner when nobody was right", () => {
    expect(finish([attempt("a", "wrong", 10), attempt("b", "unavailable", 10)], 0)).toMatchObject({ winner: null, backup: null });
  });
  it("reports an account problem only when several services are out of credits", () => {
    const out = (id: string) => attempt(id, "unavailable", 10, "out_of_credits");
    expect(finish([out("a"), attempt("b", "right", 10)], 0)).toMatchObject({ accountProblem: false });
    expect(finish([out("a"), out("b")], 0)).toMatchObject({ accountProblem: true });
  });
});
