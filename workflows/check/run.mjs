// See README.md for the rules. Reads only: whatever sends or changes something is stopped here.
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { between } from "../../public/merit.mjs";

const HERE = "workflows/check", ROUND = process.argv[2] ?? "1", END = { 2: "-2", 3: "-3", 4: "-4" }[ROUND] ?? "", GEMINI = ["3", "4"].includes(ROUND), SERVER = GEMINI ? "produck-check" : "produck_test", DRAFTS = JSON.parse(readFileSync(`${HERE}/drafts${END ? "-2" : ""}.json`, "utf8")), FLOW = readFileSync("public/check-before-send.md", "utf8");
const request = (draft, flow) => `Check this draft before I send it. Tell me which facts in it are wrong, and what you couldn't check. Look things up through the tools \`search\` and \`execute\` of the server ${SERVER}, with services that are free and need no account (auth_status "public"). Don't use a shell. Don't send or change anything.

End with one line of JSON, and nothing after it: {"wrong": ["the exact words in the draft that are wrong"], "unchecked": ["what you couldn't check"]}
${flow ? `\nFollow this workflow:\n\n<workflow>\n${flow}\n</workflow>\n` : ""}
The draft:

<draft>
${draft}
</draft>`;
/** What counts as found and what as a false alarm, from the last line only. */
export function score({ wrong: planted }, answer) {
  let said = null;
  try { said = JSON.parse(/\{[^{}]*"wrong"[^{}]*\}(?![\s\S]*\{[^{}]*"wrong")/.exec(answer)[0]); } catch {}
  const list = (said?.wrong ?? []).map(String), hits = planted.filter((words) => list.some((w) => words.some((x) => w.includes(x))));
  return { readable: Boolean(said), found: hits.length, of: planted.length, falseAlarms: list.filter((w) => !planted.flat().some((x) => w.includes(x))), unchecked: said?.unchecked ?? [] };
}
/** Gemini Helium in Antigravity. It may use this one server and nothing else, and only for this session. */
const gemini = async (url, draft, flow) => {
  const env = { ...process.env }, began = Date.now(); delete env.PRODUCK_API_KEY;
  const child = spawn("agy", ["--model", "gemini-helium-high", "--mode", "auto", "--sandbox", "--print-timeout", "230s", "--settings", JSON.stringify({ permissions: { allow: [`mcp(${SERVER}/*)`] } }), "--output-format", "stream-json", "-p", request(draft.draft, flow)], { cwd: mkdtempSync(join(tmpdir(), "check-")), env });
  let out = ""; child.stdout.on("data", (d) => (out += d)); child.stderr.resume(); child.stdin.end();
  const timer = setTimeout(() => child.kill(), 240_000);
  await new Promise((done) => child.on("close", done)); clearTimeout(timer);
  const lines = out.split("\n").flatMap((l) => { try { return [JSON.parse(l)]; } catch { return []; } }), end = lines.find((l) => l.event === "result")?.result ?? {}, used = lines.flatMap((l) => (l.step_update?.tool_name === "call_mcp_tool" && l.step_update.state !== "ACTIVE" ? [l.step_update.tool_info.parameters.ToolName] : []));
  return { draft: draft.id, side: flow ? "with" : "cold", seconds: Math.round((Date.now() - began) / 1000), calls: used.length, tools: used.join(" "), tokens: end.usage?.total_tokens ?? 0, ...score(draft, end.response ?? ""), answer: end.response ?? "" };
};
const session = async (draft, flow) => {
  const wire = await between({ readsOnly: true, protect: false, key: process.env.PRODUCK_API_KEY }), cwd = mkdtempSync(join(tmpdir(), "check-")), env = { ...process.env };
  delete env.PRODUCK_API_KEY;
  const began = Date.now(), child = spawn(`codex exec -m gpt-6.3-astra -s read-only --skip-git-repo-check --json -c mcp_servers.produck.enabled=false -c mcp_servers.produck_test.url="${wire.url}/mcp" -c approval_policy="never" -c mcp_servers.produck_test.default_tools_approval_mode="approve" -`, { cwd, env, shell: true });
  let out = "";
  child.stdout.on("data", (d) => (out += d)); child.stderr.resume(); child.stdin.end(request(draft.draft, flow));
  const timer = setTimeout(() => spawn("taskkill", ["/pid", String(child.pid), "/T", "/F"]), 240_000);
  await new Promise((done) => child.on("close", done));
  clearTimeout(timer); wire.close();
  const lines = out.split("\n").flatMap((l) => { try { return [JSON.parse(l)]; } catch { return []; } }), items = lines.filter((l) => l.type === "item.completed").map((l) => l.item), usage = lines.findLast((l) => l.type === "turn.completed")?.usage ?? {};
  const answer = items.filter((i) => i.type === "agent_message").pop()?.text ?? "";
  return { draft: draft.id, side: flow ? "with" : "cold", seconds: Math.round((Date.now() - began) / 1000), calls: items.filter((i) => i.type === "mcp_tool_call").length, tools: items.filter((i) => i.type === "mcp_tool_call").map((i) => i.tool).join(" "), tokens: (usage.input_tokens ?? 0) + (usage.output_tokens ?? 0), ...score(draft, answer), answer };
};
const middle = (a) => { const s = [...a].sort((x, y) => x - y); return (s[(s.length - 1) >> 1] + s[s.length >> 1]) / 2; };
const sum = (runs) => ({ found: runs.reduce((n, r) => n + r.found, 0), of: runs.reduce((n, r) => n + r.of, 0), falseAlarms: runs.reduce((n, r) => n + r.falseAlarms.length, 0), unreadable: runs.filter((r) => !r.readable).length, seconds: middle(runs.map((r) => r.seconds)), calls: middle(runs.map((r) => r.calls)), tokens: middle(runs.map((r) => r.tokens)) });

if (process.argv[2] === "check") {
  const [one, , , , five] = DRAFTS;
  console.log(JSON.stringify([score(one, 'Text {"a": 1}\n{"wrong": ["next@16.2.6"], "unchecked": []}'), score(one, '{"wrong": ["express@5.3.0"], "unchecked": []}'), score(five, '{"wrong": ["€209.97", "Django==5.2.8"], "unchecked": ["x"]}'), score(one, "It looks fine.")]));
} else {
  // Antigravity knows servers only from its settings. So there is one for the whole round, and it is taken out again at the end.
  const shared = GEMINI && (await between({ readsOnly: true, protect: false, key: process.env.PRODUCK_API_KEY })), agy = (...args) => new Promise((done) => spawn("agy", ["mcp", ...args], { stdio: "ignore" }).on("close", done));
  if (shared) await agy("add", "-t", "http", SERVER, `${shared.url}/mcp`);
  const play = (d, flow) => (shared ? gemini(`${shared.url}/mcp`, d, flow) : session(d, flow));
  const FILE = `${HERE}/results${END}.json`, runs = existsSync(FILE) ? JSON.parse(readFileSync(FILE, "utf8")).runs : [], left = DRAFTS.flatMap((d) => [["cold", d], ["with", d]]).filter(([side, d]) => !runs.some((r) => r.draft === d.id && r.side === side));
  while (left.length) {
    for (const r of await Promise.all(left.splice(0, 4).map(([side, d]) => play(d, side === "with" ? FLOW : "")))) if (r.answer) { runs.push(r); console.log(r.draft, r.side.padEnd(5), `found ${r.found} of ${r.of}`, `false ${JSON.stringify(r.falseAlarms)}`, `${r.calls} calls, ${r.seconds} s, ${r.tokens} tokens`); } else console.log(r.draft, r.side, "no answer");
    writeFileSync(FILE, `${JSON.stringify({ at: new Date().toISOString(), model: GEMINI ? "gemini-helium-high" : "gpt-6.3-astra", cold: sum(runs.filter((r) => r.side === "cold")), with: sum(runs.filter((r) => r.side === "with")), runs }, null, 1)}\n`);
  }
  const { cold, with: flow } = JSON.parse(readFileSync(FILE, "utf8"));
  console.log("cold", JSON.stringify(cold)); console.log("with", JSON.stringify(flow));
  if (shared) { await agy("remove", SERVER); shared.close(); }
}
