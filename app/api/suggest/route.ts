import { LIMITS } from "@/lib/table";
import { text } from "@/server/http";
import { overLimit } from "@/server/limit";
import { suggestAnswers } from "@/server/suggest";

export const dynamic = "force-dynamic";
export const maxDuration = 45;

export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const list = (v: unknown, max: number, size: number) => (Array.isArray(v) ? v.slice(0, max).map((x) => text(x, size)).filter(Boolean) : []);
  const columns = list(body?.columns, LIMITS.columns, LIMITS.name);
  const things = list(body?.things, 4, LIMITS.cell);
  if (!columns.length || !things.length) return Response.json({ error: "Add some rows and columns first." }, { status: 400 });
  const refused = await overLimit(request, "suggest");
  if (refused) return refused;
  const answers = await suggestAnswers(columns, things);
  return answers ? Response.json({ answers }) : Response.json({ error: "No suggestions right now. Type three answers you know." }, { status: 503 });
}
