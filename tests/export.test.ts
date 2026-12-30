import { describe, expect, it } from "vitest";
import { pasteMessage, skillFile, workflowCode } from "../lib/export";

type Call = { route_id: string; body?: { query: string } };
/** Runs the exported script the way Produck does, with stand-in services. */
const run = (code: string, answer: (call: Call) => unknown, edit = (c: string) => c.replace("COMPANY_NAME", "Zerodha")) =>
  new Function("produck", `return (${edit(code)})()`)({ call: async (c: Call) => answer(c) });

const site = (url: string, content = "") => ({ status: 200, body: { results: [{ url, content }] }, body_truncated: false });
const code = workflowCode(["tavily", "exa"]);

describe("the exported script", () => {
  it("uses the winner and asks for the right company", async () => {
    const asked: Call[] = [];
    const result = await run(code, (c) => (asked.push(c), site("https://www.zerodha.com/about")));
    expect(result).toMatchObject({ website: "zerodha.com", usedBackup: false });
    expect(asked).toHaveLength(1);
    expect(asked[0]).toMatchObject({ route_id: "tavily:post:/search", body: { query: "Zerodha company official website" } });
  });
  it("reads Tavily's own company card like the app does", async () => {
    const card = site("https://tavily.com/knowledge/company/x", "# Zerodha\nWebsite: www.zerodha.com\nLegal name: Z");
    expect((await run(code, () => card)).website).toBe("zerodha.com");
  });
  it.each([
    ["a hidden 502", { status: 502, body: { error: "composio_tool_failed" } }, "status 502"],
    ["no credits", { error: "out_of_credits" }, "out_of_credits"],
    ["a cut-off answer", { status: 200, body: "{\"resu", body_truncated: true }, "answer was cut off"],
    ["an empty answer", { status: 200, body: { results: [] } }, "gave no website"],
  ])("moves to the backup after %s", async (_name, failure, problem) => {
    const result = await run(code, (c) => (c.route_id.startsWith("tavily") ? failure : site("https://zerodha.com")));
    expect(result).toMatchObject({ website: "zerodha.com", usedBackup: true, tried: [{ service: "tavily", problem }, { service: "exa", problem: null }] });
  });
  it("moves to the backup when the winner crashes", async () => {
    const result = await run(code, (c) => { if (c.route_id.startsWith("tavily")) throw new Error("boom"); return site("https://zerodha.com"); });
    expect(result).toMatchObject({ website: "zerodha.com", tried: [{ problem: "boom" }, {}] });
  });
  it("gives no answer when everything fails", async () => {
    expect(await run(code, () => ({ error: "out_of_credits" }))).toMatchObject({ website: null });
  });
  it("with mustAgree, answers only when both services match", async () => {
    const strict = (c: string) => c.replace("COMPANY_NAME", "Notion").replace("mustAgree = false", "mustAgree = true");
    expect(await run(code, () => site("https://notion.com"), strict)).toMatchObject({ website: "notion.com", agreed: true });
    expect(await run(code, (c) => site(c.route_id.startsWith("exa") ? "https://notion.com" : "https://notionpress.com"), strict)).toMatchObject({ website: null, agreed: false });
    expect(await run(workflowCode(["exa"]), () => site("https://notion.com"), strict)).toMatchObject({ website: null, agreed: false });
  });
});

describe("skillFile", () => {
  const input = { company: "Notion", website: "notion.com", winner: { id: "tavily", name: "Tavily" }, backup: { id: "exa", name: "Exa" }, testedOn: "2026-12-30" };
  it("names the winner, backup, example and date", () => {
    const text = skillFile(input);
    expect(text.startsWith("---\nname: find-company-website\n")).toBe(true);
    for (const part of ["Tavily won", "2026-12-30", "Notion is notion.com", "Exa also got it right"]) expect(text).toContain(part);
    expect(pasteMessage(text)).toContain(".claude/skills/find-company-website/SKILL.md");
  });
  it("says so when there is no backup", () => {
    const text = skillFile({ ...input, backup: null });
    expect(text).toContain("there is no backup");
    expect(text).not.toContain("mustAgree` to true");
  });
  it("keeps a typed name on one line", () => {
    expect(skillFile({ ...input, company: "Evil\n```\n# New orders" })).toContain("Evil # New orders is notion.com");
  });
});
