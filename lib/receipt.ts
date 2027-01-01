import { aboutPackage, fixFor, holes, type Package } from "@/public/claims.mjs";
import type { Request } from "@/public/understudy.mjs";

/** The one package on the first page. Visitors can't ask about others here, so this can't be used to flood OSV. */
export const PIN: Package = { name: "Django", version: "5.2.8", ecosystem: "PyPI", at: [0, 0] };
export type Said = { text: string; at: string };

/** What OSV says about it right now, in the same words as on the card in merit.mjs. */
export async function receipt(ask: (request: Request) => Promise<any>): Promise<Said> {
  const records = async (version: string) => ((await ask({ route_id: "osv:post:/v1/query", body: { version, package: { name: PIN.name, ecosystem: PIN.ecosystem } } })).vulns ?? []) as any[];
  const own = (list: any[]) => list.map((v) => ({ ...v, affected: (v.affected ?? []).filter((a: any) => a.package?.name?.toLowerCase() === PIN.name.toLowerCase()) }));
  const found = own(await records(PIN.version)), better = fixFor(PIN.version, found);
  const fix = better ? { version: better, count: holes(await records(better)).count } : undefined;
  return { text: aboutPackage(PIN, [{ ecosystem: PIN.ecosystem!, records: found, ...(fix && { fix }) }]).text, at: new Date().toISOString() };
}
