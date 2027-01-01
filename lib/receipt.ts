import { aboutPackage, fixFor, holes, osvRecords, type Package } from "@/public/claims.mjs";
import type { Request } from "@/public/understudy.mjs";

/** The one package on the first page. Visitors can't ask about others here, so this can't be used to flood OSV. */
export const PIN: Package = { name: "Django", version: "5.2.8", ecosystem: "PyPI", at: [0, 0] };
export type Said = { text: string; at: string };

/** What OSV says about it right now, in the same words as on the card in merit.mjs. Throws when it gives no proper answer. */
export async function receipt(ask: (request: Request) => Promise<any>): Promise<Said> {
  const own = { name: PIN.name, ecosystem: PIN.ecosystem! };
  const look = async (version: string) => osvRecords({ status: 200, body: await ask({ route_id: "osv:post:/v1/query", body: { version, package: own } }) });
  const found = await look(PIN.version);
  if (!found) throw new Error("no proper answer");
  const version = fixFor(PIN.version, found.records, own), better = version ? await look(version).catch(() => null) : null;
  return { text: aboutPackage(PIN, [{ ecosystem: own.ecosystem, ...found, ...(better && !better.more && { fix: { version: version!, count: holes(better.records).count } }) }]).text, at: new Date().toISOString() };
}
