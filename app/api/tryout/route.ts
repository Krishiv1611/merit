import { hostOf } from "@/lib/grade";
import { ProduckError } from "@/lib/produck";
import { runWebsiteTryout } from "@/lib/tryout";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(request: Request) {
  // This route spends credits and has no usage cap yet, so it stays off in production.
  if (process.env.NODE_ENV === "production") return Response.json({ error: "not_open_yet" }, { status: 404 });

  const input = await request.json().catch(() => null);
  const company = typeof input?.company === "string" ? input.company.trim() : "";
  const website = typeof input?.website === "string" ? hostOf(input.website) : null;
  if (!company || company.length > 80 || !website) {
    return Response.json({ error: "Give a company name and its website." }, { status: 400 });
  }
  try {
    return Response.json(await runWebsiteTryout(company, website));
  } catch (error) {
    if (error instanceof ProduckError) return Response.json({ error: error.kind, message: error.message }, { status: 503 });
    throw error;
  }
}
