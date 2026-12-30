import { overLimit } from "@/server/limit";
import { runOnProduck, ProduckError } from "@/server/produck";

export const dynamic = "force-dynamic";

/** Proves the server can use both Produck tools without revealing the key. */
export async function GET(request: Request) {
  const refused = await overLimit(request, "free");
  if (refused) return refused;
  try {
    const [services, sum] = await Promise.all([
      runOnProduck<number>("search", "async () => services.length"),
      runOnProduck<number>("execute", "async () => 1 + 1"),
    ]);
    return Response.json({ ok: services > 0 && sum === 2, services });
  } catch (error) {
    const kind = error instanceof ProduckError ? error.kind : "unknown";
    return Response.json({ ok: false, kind }, { status: 503 });
  }
}
