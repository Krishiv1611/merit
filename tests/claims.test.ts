import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { aboutPackage, aboutProject, blanks, claims, fixFor, holes, namesOf, osvRecords } from "../public/claims.mjs";

const range = (...pairs: [string, string?][]) => pairs.map(([introduced, fixed]) => ({ package: { name: "django", ecosystem: "PyPI" }, ranges: [{ type: "ECOSYSTEM", events: [{ introduced }, ...(fixed ? [{ fixed }] : [])] }] }));
const DJANGO = [
  { id: "GHSA-1", aliases: ["CVE-1"], database_specific: { severity: "CRITICAL" }, affected: range(["5.2", "5.2.9"], ["6.0", "6.0.2"]) },
  { id: "PYSEC-1", aliases: ["CVE-1"], affected: range(["5.2", "5.2.9"]) },
  { id: "GHSA-2", database_specific: { severity: "LOW" }, affected: range(["4.2", "4.2.30"], ["5.2", "5.2.17"]) },
];
it.each([
  ["pin lodash@4.17.23 and axios@1.15.0 (npm)", [["lodash", "4.17.23", "npm"], ["axios", "1.15.0", "npm"]]],
  ["pip install Django==5.2.8", [["Django", "5.2.8", "PyPI"]]],
  ["pip install 'Django[argon2]==5.2.8'.", [["Django", "5.2.8", "PyPI"]]],
  ["@babel/core@7.20.0 from npm", [["@babel/core", "7.20.0", "npm"]]],
  ["Please use Django 5.2.8.", [["Django", "5.2.8", null]]],
  ["Please pin (PyPI): Django@5.2.8, Pillow@12.0.0. Django@5.2.8 again.", [["Django", "5.2.8", "PyPI"], ["Pillow", "12.0.0", "PyPI"]]],
  ["It is for npm and for pip install users: ws@8.18.3", [["ws", "8.18.3", null]]],
  ['{ "version": "1.2.3", "dependencies": { "lodash": "4.17.20" } } in package.json', [["lodash", "4.17.20", "npm"]]],
  ["npm install redis@4.6.0. Deadline 01.01.2027. Then docker 24.1.0", [["redis", "4.6.0", "npm"]]],
  ["npm install bar@1.2.3\nrequirements.txt: bar==1.2.3", [["bar", "1.2.3", "npm"], ["bar", "1.2.3", "PyPI"]]],
  ["Bump axios from 1.15.0 to 1.23.0 in package.json, and ws from v8.18.3 to v8.23.4.", [["axios", "1.23.0", "npm"], ["ws", "8.23.4", "npm"]]],
  ["Please pin these PyPI packages:\n- Django@5.2.8\n- Pillow@12.0.0", [["Django", "5.2.8", "PyPI"], ["Pillow", "12.0.0", "PyPI"]]],
  ["The backend uses pip install.\nUpgrade lodash 4.17.20 today.", [["lodash", "4.17.20", null]]],
  ['We install from PyPI.\n"@babel/core": "7.23.0"', [["@babel/core", "7.23.0", "npm"]]],
  ["go get github.com/gin-gonic/gin@v1.9.1 and golang.org/x/crypto@v0.14.0", [["github.com/gin-gonic/gin", "1.9.1", "Go"], ["golang.org/x/crypto", "0.14.0", "Go"]]],
  ["Please verify total == 19.99 and version == 1.2 before sending.", []],
  ["ssh root@10.0.0.1, mail asha@example.com, needs Node 24.13.0 and Python 3.12.1", []],
  ["upgrade to 5.2.8, version 1.2.3, lodash@^4.17.20, @types/node, it costs 4,584.44", []],
])("finds the packages in %j", (message, want) => {
  const found = claims(message).packages;
  expect(found.map((p) => [p.name, p.version, p.ecosystem])).toEqual(want);
  for (const p of found) expect(message.slice(...p.at)).toContain(p.version);
});
it("finds GitHub projects, once each", () => {
  const found = claims("See https://github.com/vercel/next.js/releases/tag/v16.2.6, github.com/a-b/c.git. And https://github.com/vercel/next.js. Not https://github.com/features/actions or https://gist.github.com/x/y.").projects;
  expect(found.map((p) => `${p.owner}/${p.repo}`)).toEqual(["vercel/next.js", "a-b/c"]);
});
it("counts a hole once, whatever it is called", () => {
  expect(holes([{ id: "GHSA-1", aliases: ["CVE-1"], database_specific: { severity: "HIGH" } }, { id: "PYSEC-1", aliases: ["CVE-1"] }, { id: "GHSA-2", database_specific: { severity: "LOW" } }])).toEqual({ count: 2, worst: "HIGH" });
  expect(holes([{ id: "A", aliases: ["B"] }, { id: "C", aliases: ["D"] }, { id: "E", aliases: ["B", "D"] }])).toEqual({ count: 1, worst: null, unrated: 1 });
  expect(holes([{ id: "A", withdrawn: "2026-01-01T00:00:00Z" }])).toEqual({ count: 0, worst: null });
});
it("finds the lowest version on the same line that is above every fix", () => {
  expect(fixFor("5.2.8", DJANGO)).toBe("5.2.17");
  expect(fixFor("6.0.1", DJANGO.slice(0, 1))).toBe("6.0.2");
  expect(fixFor("5.2.8", [...DJANGO, { id: "X", affected: range(["5.0"]) }])).toBe("5.2.17");
  expect(fixFor("5.2.8", [{ id: "X", affected: range(["5.0", "6.0.1"]) }])).toBeNull();
  expect(fixFor("5.2.8", [])).toBeNull();
});
const p = { name: "Django", version: "5.2.8", ecosystem: "PyPI" as const, at: [0, 0] as [number, number] };
it("says what OSV says, and nothing more", () => {
  expect(aboutPackage(p, [{ ecosystem: "PyPI", records: DJANGO, fix: { version: "5.2.17", count: 0 } }])).toEqual({ text: "OSV lists 2 known holes in Django 5.2.8, the worst one critical. It lists none in 5.2.17.", level: "bad" });
  expect(aboutPackage(p, [{ ecosystem: "PyPI", records: DJANGO, fix: { version: "5.2.17", count: 3 } }]).text).toBe("OSV lists 2 known holes in Django 5.2.8, the worst one critical.");
  expect(aboutPackage(p, [{ ecosystem: "PyPI", records: DJANGO.slice(2) }])).toEqual({ text: "OSV lists 1 known hole in Django 5.2.8, rated low.", level: "note" });
  expect(aboutPackage(p, [{ ecosystem: "PyPI", records: [] }])).toEqual({ text: "OSV lists no hole in Django 5.2.8 on PyPI. A wrong name looks the same.", level: "note" });
  // The message names no ecosystem: both were asked, and the answer says where it is from.
  const q = { ...p, ecosystem: null }, none = { ecosystem: "npm", records: [] };
  expect(aboutPackage(q, [none, { ecosystem: "PyPI", records: DJANGO }]).text).toBe("OSV lists 2 known holes in Django 5.2.8 on PyPI, the worst one critical.");
  expect(aboutPackage(q, [none, { ecosystem: "PyPI", records: [] }]).text).toBe("OSV lists no hole in Django 5.2.8 on npm or PyPI. A wrong name looks the same.");
  expect(aboutPackage(p, null)).toEqual({ text: "OSV couldn't be asked about Django 5.2.8.", level: "unknown" });
});
it("says what GitHub shows", () => {
  const p = { owner: "vercel", repo: "next.js", at: [0, 0] as [number, number] };
  expect(aboutProject(p, { status: 200, body: { archived: true } }, null)).toEqual({ text: "GitHub: vercel/next.js is archived. Nobody looks after it any more.", level: "bad" });
  expect(aboutProject(p, { status: 200, body: { archived: false } }, { status: 200, body: { tag_name: "v16.5.3", published_at: "2026-12-17T14:03:24Z" } })).toEqual({ text: "GitHub: vercel/next.js is there. Its newest release is v16.5.3, of 17 Dec 2026.", level: "note" });
  expect(aboutProject(p, { status: 200, body: { archived: false } }, { status: 404, body: {} }).text).toBe("GitHub: vercel/next.js is there.");
  expect(aboutProject(p, { status: 404, body: {} }, null)).toEqual({ text: "GitHub doesn't show vercel/next.js: it is private, renamed or not there.", level: "bad" });
  for (const no of [null, { status: 403, body: {} }, { status: 503, body: {} }]) expect(aboutProject(p, no, null)).toEqual({ text: "GitHub couldn't be asked about vercel/next.js.", level: "unknown" });
});
it("is the same in the one file that people download", () => {
  const cut = (path: string) => /\/\*claims\*\/([\s\S]*?)\/\*claims\*\//.exec(readFileSync(path, "utf8"))![1]!.replace(/\r/g, "");
  expect(cut("public/merit.mjs")).toBe(cut("public/claims.mjs"));
});
it("finds the blanks that nobody filled in", () => {
  expect(blanks("Hi undefined,\nyour price is €NaN, {{price}}.\nBest,\n[Your Name]\n<insert link>").map((b) => b.text)).toEqual(["undefined", "€NaN", "{{price}}", "[Your Name]", "<insert link>"]);
  expect(blanks("Hi Asha, see [1] and [the docs](https://a.test). TypeError: undefined is not a function. array[index], {a: 1}, <b>bold</b>, [x] done, NaN means not a number")).toEqual([]);
});

// Found in the review.
it("takes only a whole and honest answer for an answer", () => {
  expect(osvRecords({ status: 200, body: {} })).toEqual({ records: [], more: false });
  expect(osvRecords({ status: 200, body: { vulns: [{ id: "A" }], next_page_token: "p2" } })).toEqual({ records: [{ id: "A" }], more: true });
  for (const no of [null, { status: 503, body: {} }, { status: 200, body: "Service unavailable" }, { status: 200, body: { message: "Service unavailable" } }, { status: 200, body: { vulns: "x" } }, { status: 200, body: null }]) expect(osvRecords(no as any)).toBeNull();
  expect(aboutProject({ owner: "a", repo: "b", at: [0, 0] }, { status: 200, body: { message: "Service unavailable" } }, null).level).toBe("unknown");
});
it("takes a fix only from the same package in the same ecosystem", () => {
  const records = [{ id: "A", affected: [{ package: { name: "django", ecosystem: "PyPI" }, ranges: [{ type: "ECOSYSTEM", events: [{ introduced: "5" }, { fixed: "5.2.9" }] }] }, { package: { name: "django", ecosystem: "npm" }, ranges: [{ type: "SEMVER", events: [{ introduced: "5.0.0" }, { fixed: "5.9.9" }] }] }, { package: { name: "django-x", ecosystem: "PyPI" }, ranges: [{ type: "ECOSYSTEM", events: [{ introduced: "5" }, { fixed: "5.8" }] }] }] }];
  expect(fixFor("5.2.8", records, { name: "Django", ecosystem: "PyPI" })).toBe("5.2.9");
});
it("puts the worst first, not the most, and says when the list goes on", () => {
  const q = { ...p, ecosystem: null }, low = { id: "L1", database_specific: { severity: "LOW" } };
  expect(aboutPackage(q, [{ ecosystem: "npm", records: [low, { ...low, id: "L2" }] }, { ecosystem: "PyPI", records: DJANGO.slice(0, 1) }])).toEqual({ text: "OSV lists 1 known hole in Django 5.2.8 on PyPI, rated critical. It also lists 2 on npm.", level: "bad" });
  expect(aboutPackage(p, [{ ecosystem: "PyPI", records: [low], more: true }])).toEqual({ text: "OSV lists at least 1 known hole in Django 5.2.8. The list goes on, and we read only its first page.", level: "unknown" });
});
it("knows that people write names that aren't the package's", () => {
  expect(namesOf({ ...p, name: "Next.js", loose: true }, "npm")).toEqual(["next.js", "next"]);
  expect(namesOf({ ...p, name: "React", loose: true }, "npm")).toEqual(["react"]);
  expect(namesOf({ ...p, name: "JSONStream" }, "npm")).toEqual(["JSONStream"]);
  expect(namesOf({ ...p, name: "Django", loose: true }, "PyPI")).toEqual(["Django"]);
  expect(aboutPackage({ ...p, name: "Next.js", ecosystem: "npm" }, [{ ecosystem: "npm", records: [] }, { ecosystem: "npm", records: [] }]).text).toBe("OSV lists no hole in Next.js 5.2.8 on npm. A wrong name looks the same.");
});

// Found in the second review.
it("doesn't call one the worst when others have no rating", () => {
  const low = { id: "L", database_specific: { severity: "LOW" } }, bare = { id: "P" };
  expect(holes([low, bare])).toEqual({ count: 2, worst: "LOW", unrated: 1 });
  expect(aboutPackage(p, [{ ecosystem: "PyPI", records: [low, bare] }])).toEqual({ text: "OSV lists 2 known holes in Django 5.2.8, the worst rated one low, 1 without a rating.", level: "unknown" });
  expect(aboutPackage(p, [{ ecosystem: "PyPI", records: [bare] }])).toEqual({ text: "OSV lists 1 known hole in Django 5.2.8, without a rating.", level: "unknown" });
  expect(aboutPackage(p, [{ ecosystem: "PyPI", records: [DJANGO[0], bare] }]).text).toBe("OSV lists 2 known holes in Django 5.2.8, the worst one critical.");
});
it("says what it didn't read when a list goes on", () => {
  const high = { id: "H", database_specific: { severity: "HIGH" } };
  expect(aboutPackage(p, [{ ecosystem: "PyPI", records: [high], more: true }])).toEqual({ text: "OSV lists at least 1 known hole in Django 5.2.8, among them a high one. The list goes on, and we read only its first page.", level: "bad" });
  expect(aboutPackage(p, [{ ecosystem: "PyPI", records: [], more: true }])).toEqual({ text: "OSV's list for Django 5.2.8 goes on, and we read only its first page. That one names no hole.", level: "unknown" });
  const q = { ...p, ecosystem: null };
  expect(aboutPackage(q, [{ ecosystem: "PyPI", records: [DJANGO[0]] }, { ecosystem: "npm", records: [high], more: true }]).text).toContain("It also lists at least 1 on npm.");
});

// Found in the third review.
it("doesn't take an ecosystem from a neighbour in the list", () => {
  expect(claims("Release notes:\n- Updated go.mod for Go 1.22\n- lodash 4.17.20").packages).toMatchObject([{ name: "lodash", ecosystem: null }]);
  expect(claims("Run npm install with:\n- react 19.2.1\n- lodash 4.17.20").packages.map((x) => x.ecosystem)).toEqual(["npm", "npm"]);
});
it("leaves the full stop out of a test release", () => {
  const text = "We upgraded next@14.2.0-canary.5.";
  const [x] = claims(text).packages;
  expect([x!.version, text.slice(...x!.at)]).toEqual(["14.2.0-canary.5", "next@14.2.0-canary.5"]);
});
it("reads a range that opens and closes twice, and recommends no test release", () => {
  const twice = (...events: object[]) => [{ id: "X", affected: [{ ranges: [{ type: "SEMVER", events }] }] }];
  expect(fixFor("16.2.6", twice({ introduced: "16.0.0" }, { fixed: "16.0.5" }, { introduced: "16.2.0" }, { fixed: "16.2.9" }))).toBe("16.2.9");
  expect(fixFor("16.1.0", twice({ introduced: "16.0.0" }, { fixed: "16.0.5" }, { introduced: "16.2.0" }, { fixed: "16.2.9" }))).toBeNull();
  expect(fixFor("16.2.6", twice({ introduced: "16.0.0" }, { fixed: "16.0.5" }, { introduced: "16.2.0" }))).toBeNull();
  expect(fixFor("16.2.6", twice({ introduced: "0" }, { fixed: "16.2.7-canary.1" }))).toBeNull();
  expect(fixFor("16.2.6", twice({ introduced: "0" }, { last_affected: "16.2.0" }))).toBeNull();
});

// Gemini wrote this one on 1 January, and the card said "OSV lists no hole in unreleased 13.1.0".
it("doesn't take a word about a version for a package", () => {
  for (const word of ["the unreleased", "the latest", "our current", "the stable", "below", "at least", "the newest", "the patched", "the vulnerable"]) expect(claims(`It is fixed in ${word} 13.1.0.`).packages, word).toEqual([]);
  expect(claims("lodash 4.17.20 and the unreleased 4.18.1").packages.map((x) => x.name)).toEqual(["lodash"]);
});

// Claude Code wrote the pins in both ways on 1 January, and the card said everything twice.
it("takes a version that is written in two ways for one", () => {
  const text = "- Django@6.1.4\n- Pillow@13.0.0\n\nIn requirements.txt:\n\nDjango==6.1.4\nPillow==13.0.0";
  expect(claims(text).packages.map((x) => [text.slice(...x.at), x.ecosystem])).toEqual([["Django@6.1.4", "PyPI"], ["Pillow@13.0.0", "PyPI"]]);
  // Two different ecosystems stay two.
  expect(claims('pip install marked==5.2.1, and "marked": "5.2.1" in package.json').packages).toHaveLength(2);
});
