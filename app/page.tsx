import { App } from "@/components/App";
import opening from "@/data/opening.json";
import type { Opening } from "@/lib/sheet";
import type { Passed } from "@/lib/types";
import { signAsk } from "@/server/find";

// Signatures depend on this server's key, which is only there when it runs.
export const dynamic = "force-dynamic";

export default function Home() {
  const list = opening as unknown as Opening;
  const sign = (p: Passed | null): Passed | null => p && { ...p, ask: process.env.PRODUCK_API_KEY ? signAsk(p.ask) : p.ask };
  const results = list.results.map((r) => r && { ...r, winner: sign(r.winner), backup: sign(r.backup) });
  return <App opening={{ ...list, results }} />;
}
