import { describe, expect, it } from "vitest";
import { failureOf, gradeWebsite, hostOf, sameSite } from "../lib/grade";
import { fill, readAnswer, WEBSITE_ADAPTERS } from "../lib/registry";

const reader = (id: string) => (body: unknown) => readAnswer(WEBSITE_ADAPTERS[id]!.read, body);
const exa = reader("exa");
const ok = (body: unknown) => ({ status: 200, body, body_truncated: false });

describe("failureOf", () => {
  it("sees a 502 hidden inside a successful response", () => {
    expect(failureOf({ status: 502, body: { error: "composio_tool_failed" } })).toEqual({
      verdict: "unavailable",
      reason: "service answered 502 (composio_tool_failed)",
    });
  });
  it("treats out_of_credits as unavailable, never as wrong", () => {
    expect(failureOf({ error: "out_of_credits" })?.verdict).toBe("unavailable");
  });
  it("separates services that need an account", () => {
    expect(failureOf({ error: "unauthenticated_access" })?.verdict).toBe("needs_account");
    expect(failureOf({ status: 401, body: {} })?.verdict).toBe("needs_account");
  });
  it("catches answers cut off into plain text", () => {
    expect(failureOf({ status: 200, body: '{"results":[{', body_truncated: true })?.reason).toBe("answer was cut off");
  });
  it("accepts a normal answer", () => {
    expect(failureOf(ok({ results: [] }))).toBeNull();
  });
});

describe("hostOf and sameSite", () => {
  it("reads hosts from links and bare names", () => {
    expect(hostOf("https://www.Postman.com/about")).toBe("postman.com");
    expect(hostOf("linear.app")).toBe("linear.app");
    expect(hostOf("not a site")).toBeNull();
    expect(hostOf("")).toBeNull();
  });
  it("accepts subdomains but not lookalikes", () => {
    expect(sameSite("learning.postman.com", "postman.com")).toBe(true);
    expect(sameSite("notpostman.com", "postman.com")).toBe(false);
    expect(sameSite("postman.com.evil.io", "postman.com")).toBe(false);
  });
});

describe("gradeWebsite", () => {
  it("marks right and wrong answers", () => {
    expect(gradeWebsite(ok({ results: [{ url: "https://www.postman.com/" }] }), exa, "postman.com").verdict).toBe("right");
    expect(gradeWebsite(ok({ results: [{ url: "https://en.wikipedia.org/wiki/Mail_carrier" }] }), exa, "postman.com")).toMatchObject({
      verdict: "wrong",
      answer: "en.wikipedia.org",
    });
  });
  it("marks an empty answer wrong instead of crashing", () => {
    expect(gradeWebsite(ok({ results: [] }), exa, "postman.com").verdict).toBe("wrong");
    expect(gradeWebsite(ok(null), exa, "postman.com").verdict).toBe("wrong");
  });
});

describe("tavily", () => {
  const extract = reader("tavily");
  it("reads the website from Tavily's own company card", () => {
    const card = { results: [{ url: "https://tavily.com/knowledge/company/MEsTt2oWa6DL", content: "# Zerodha\nWebsite: www.zerodha.com\nLegal name: Zerodha Broking Ltd." }] };
    expect(gradeWebsite(ok(card), extract, "zerodha.com").verdict).toBe("right");
  });
  it("uses the link for ordinary results", () => {
    expect(extract({ results: [{ url: "https://linear.app/", content: "Website: elsewhere.com" }] })).toBe("https://linear.app/");
  });
});

describe("fill", () => {
  it("puts the company name in without treating it as a pattern", () => {
    expect(fill(WEBSITE_ADAPTERS.exa!.request, "A$& B")).toEqual({ body: { query: "A$& B company official website", numResults: 1 } });
  });
});
