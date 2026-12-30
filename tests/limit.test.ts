import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const { overLimit } = await import("../lib/limit");
const request = (ip = "1.2.3.4") => new Request("https://merit.test/api/tryout", { method: "POST", headers: { "x-forwarded-for": ip } });
const answers = (result: unknown) => vi.fn(async (_url: string, _init: RequestInit) => Response.json({ result }));

describe("overLimit", () => {
  beforeEach(() => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("UPSTASH_REDIS_REST_URL", "https://counter.test");
    vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "token");
    vi.spyOn(console, "error").mockImplementation(() => {});
  });
  afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

  it("lets a run through and reserves its calls", async () => {
    const fetch = answers("ok");
    vi.stubGlobal("fetch", fetch);
    expect(await overLimit(request(), "tryout")).toBeNull();
    const command = JSON.parse(String(fetch.mock.calls[0]![1].body));
    expect(command[0]).toBe("EVAL");
    expect(command.slice(5)).toEqual(["3", "90", "8"]);
  });
  it("never sends a visitor's address to the counter, and separates visitors", async () => {
    const fetch = answers("ok");
    vi.stubGlobal("fetch", fetch);
    await overLimit(request("1.2.3.4"), "tryout");
    await overLimit(request("5.6.7.8"), "tryout");
    const [a, b] = fetch.mock.calls.map((c) => String(c[1].body));
    expect(a).not.toContain("1.2.3.4");
    expect(JSON.parse(a!)[4]).not.toBe(JSON.parse(b!)[4]);
  });
  it.each(["total", "visitor"])("refuses when the %s limit is reached", async (why) => {
    vi.stubGlobal("fetch", answers(why));
    const response = await overLimit(request(), "takeout");
    expect(response?.status).toBe(429);
    expect(await response?.json()).toMatchObject({ why });
  });
  it("stays off when the counter is missing, broken or odd", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("down"); }));
    expect((await overLimit(request(), "tryout"))?.status).toBe(503);
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ error: "WRONGPASS" }, { status: 401 })));
    expect((await overLimit(request(), "tryout"))?.status).toBe(503);
    vi.stubEnv("UPSTASH_REDIS_REST_URL", "");
    expect((await overLimit(request(), "tryout"))?.status).toBe(503);
  });
  it("does not limit local development", async () => {
    vi.stubEnv("NODE_ENV", "development");
    expect(await overLimit(request(), "tryout")).toBeNull();
  });
});
