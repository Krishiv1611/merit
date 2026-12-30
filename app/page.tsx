import { App } from "@/components/App";
import opening from "@/data/opening.json";
import type { Opening } from "@/lib/sheet";
import { signResult } from "@/server/find";

// Signatures depend on this server's key, which is only there when it runs.
export const dynamic = "force-dynamic";

export default function Home() {
  const list = opening as unknown as Opening;
  const results = list.results.map((r) => (r && process.env.PRODUCK_API_KEY ? signResult(r) : r));
  return <App opening={{ ...list, results }} />;
}
