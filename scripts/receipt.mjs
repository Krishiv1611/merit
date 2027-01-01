// Saves what OSV says about the package on the first page, for when it can't be asked. Free.
// Usage: node --env-file=.env.local scripts/receipt.mjs
import { writeFileSync } from "node:fs";
import { aboutPackage, fixFor, holes } from "../public/claims.mjs";
import { viaProduck } from "../public/understudy.mjs";
const ask = viaProduck({ key: process.env.PRODUCK_API_KEY }), records = async (version) => (await ask({ route_id: "osv:post:/v1/query", body: { version, package: { name: "Django", ecosystem: "PyPI" } } })).vulns ?? [];
const found = (await records("5.2.8")).map((v) => ({ ...v, affected: (v.affected ?? []).filter((a) => a.package?.name?.toLowerCase() === "django") })), version = fixFor("5.2.8", found);
const { text } = aboutPackage({ name: "Django", version: "5.2.8", ecosystem: "PyPI" }, [{ ecosystem: "PyPI", records: found, ...(version && { fix: { version, count: holes(await records(version)).count } }) }]);
writeFileSync("data/receipt.json", `${JSON.stringify({ text, at: new Date().toISOString() }, null, 1)}\n`);
console.log(text);
