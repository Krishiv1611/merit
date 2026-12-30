import { execFile } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { describe, expect, it } from "vitest";
import { callFor, fileFor } from "../lib/call";
import type { Rule } from "../lib/learn";
import type { Template } from "../lib/plan";
import type { Passed } from "../lib/types";
import type { Kind } from "../lib/value";

const passed = (template: Template, rules: Rule[], gives: Kind = "text", of = "Company"): Passed => ({ ask: { service: "s", name: "Some Service", paid: false, sig: "secret-signature", template }, rules, proven: 3, ms: 1, want: "Headquarters", of, gives });
type Sent = { route_id: string; query?: { q: string }; path_params?: { title: string }; body?: { query: string } };
const run = (p: Passed, input: string, answer: (r: Sent) => unknown) => (new Function("produck", `return (${callFor(p)})`)({ call: async (r: Sent) => answer(r) }) as (i: string) => Promise<string | null>)(input);
const lookup: Template = { route_id: "s:get:/x", query: { q: "{input}" } };
const page: Template = { route_id: "s:get:/{title}", path_params: { title: "{input_}" } };
const html = (rows: string, p = "") => `<html><title>T</title><table>${rows}</table><p>${p}</p></html>`;

describe("the call an agent takes away", () => {
  it.each<[string, Passed, unknown, string | null]>([
    ["a field", passed(lookup, [{ path: ["results", "0", "country"] }]), { results: [{ country: "Kenya" }] }, "Kenya"],
    ["a labelled line", passed(lookup, [{ path: ["t"], label: "Website" }], "website"), { t: "# Co\nWebsite: www.linear.app/about" }, "linear.app"],
    ["a first part", passed(lookup, [{ path: ["hq"], first: true, words: true }]), { hq: "San Mateo, California" }, "San Mateo"],
    ["a street", passed(lookup, [{ path: ["hq"], first: true, words: true }]), { hq: "11-1 Kamitoba, Kyoto" }, null],
    ["a year", passed(lookup, [{ path: ["f"], year: true }], "number"), { f: "2 July 1981; 45 years ago" }, "1981"],
    ["a number", passed(lookup, [{ path: ["n"] }], "number"), { n: 93.51234 }, "93.51"],
    ["a shrug", passed(lookup, [{ path: ["hq"] }]), { hq: "Unknown" }, null],
    ["the second of two places", passed(lookup, [{ path: ["a"] }, { path: ["b"] }]), { b: "Pune" }, "Pune"],
  ])("reads %s like the app does", async (_, p, body, want) => expect(await run(p, "X", () => ({ status: 200, body }))).toBe(want));
  it("reads pages, follows their redirects, and tries the name with its kind", async () => {
    const p = passed(page, [{ path: ["facts", "Headquarters"], first: true }]);
    const site: Record<string, unknown> = {
      Tata_Motors: { status: 200, body: html("<tr><th>Headquarters</th><td>Mumbai, India</td></tr>") },
      Apple: { status: 200, body: html("<tr><th>Family</th><td>Rosaceae</td></tr>") },
      "Apple_(company)": { status: 301, headers: { location: "/page/Apple_Inc./html" } },
      "Apple_Inc.": { status: 200, body: html("<tr><th>Headquarters</th><td>Cupertino, California</td></tr>", "Apple Inc. is an American multinational technology company based in Cupertino.") },
      Delta: { status: 200, body: "<html><p>Delta may refer to:</p></html>" },
    };
    const at = (r: Sent) => site[r.path_params!.title] ?? { status: 404 };
    expect(await run(p, "Tata Motors", at)).toBe("Mumbai");
    expect(await run(p, "Apple", at)).toBe("Cupertino");
    for (const name of ["Zyqvorn Labs", "Delta"]) expect(await run(p, name, at)).toBeNull();
  });
  it("gives null, never a guess, when anything goes wrong", async () => {
    const p = passed(lookup, [{ path: ["c"] }]);
    for (const raw of [{ status: 502, body: { c: "x" } }, { status: 404 }, { error: "boom" }, { status: 200, body: "{\"c\":\"x\"", body_truncated: true }, { status: 200, body: {} }]) expect(await run(p, "X", () => raw)).toBeNull();
    expect(await run(p, "X", () => { throw new Error("lost"); })).toBeNull();
    const words = passed({ route_id: "s:post:/search", body: { query: "{input} HQ" } }, [{ path: ["answer"] }]);
    expect(await run(words, "Zyqvorn Labs", () => ({ status: 200, body: { answer: "Pune", results: [{ title: "zyvor" }] } }))).toBeNull();
    expect(await run(words, "Freshworks", () => ({ status: 200, body: { answer: "San Mateo", results: [{ title: "Freshworks Inc." }] } }))).toBe("San Mateo");
  });
  it("carries no signature", () => expect(callFor(passed(page, [{ path: ["a"] }]))).not.toContain("secret-signature"));
});

describe("the file for any project", () => {
  const node = promisify(execFile);
  it("runs with plain Node, and says what is wrong with the key", async () => {
    const answers: Record<string, unknown> = { Nairobi: { status: 200, body: { results: [{ country: "Kenya" }] } } };
    const server = createServer((request, response) => {
      let text = "";
      request.on("data", (d) => (text += d)).on("end", async () => {
        if (request.headers.authorization !== "Bearer good-key") return void response.writeHead(401).end("{}");
        const { code } = JSON.parse(text).params.arguments;
        const result = await new Function("produck", `return (${code})()`)({ call: async (r: Sent) => answers[r.query!.q] ?? { status: 404 } });
        response.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ result: { structuredContent: { result } } }));
      });
    });
    await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
    const folder = mkdtempSync(join(tmpdir(), "call-"));
    try {
      writeFileSync(join(folder, "lookup.mjs"), fileFor(passed(lookup, [{ path: ["results", "0", "country"] }], "text", "City")));
      writeFileSync(join(folder, "try.mjs"), 'import { lookup } from "./lookup.mjs";\ntry { console.log(JSON.stringify([await lookup("Nairobi"), await lookup("Zyqvorn")])); } catch (e) { console.log(e.message); }\n');
      const go = async (key: string) => (await node(process.execPath, ["try.mjs"], { cwd: folder, env: { ...process.env, PRODUCK_API_KEY: key, PRODUCK_URL: `http://127.0.0.1:${(server.address() as AddressInfo).port}` } })).stdout.trim();
      expect(await go("good-key")).toBe('["Kenya",null]');
      expect(await go("bad-key")).toBe("Produck didn't accept PRODUCK_API_KEY.");
      expect(await go("")).toContain("Set PRODUCK_API_KEY first");
    } finally {
      server.close();
      rmSync(folder, { recursive: true, force: true });
    }
  }, 15_000);
});
