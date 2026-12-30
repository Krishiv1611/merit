import { LIMITS } from "@/lib/table";
import { findServices } from "@/server/find";
import { ownKey, problem, text } from "@/server/http";
import { overLimit } from "@/server/limit";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

/** Asks Produck which services could fill a column, and works out how to ask each one. */
export async function POST(request: Request) {
  const job = await request.json().catch(() => null);
  const column = text(job?.column, LIMITS.name);
  const from = text(job?.from, LIMITS.name);
  const inputs = Array.isArray(job?.inputs) ? job.inputs.slice(0, LIMITS.rows).map((v: unknown) => text(v, LIMITS.cell)).filter(Boolean) : [];
  if (!column || !from || !inputs.length) return Response.json({ error: "Name the column and add some rows first." }, { status: 400 });
  const key = ownKey(request);
  const refused = key ? null : await overLimit(request, "free");
  if (refused) return refused;
  try {
    return Response.json(await findServices({ purpose: job.purpose === "confirm" ? "confirm" : "answer", column, from, inputs }, key));
  } catch (error) {
    return problem(error);
  }
}
