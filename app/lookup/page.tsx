import type { Metadata } from "next";
import { App } from "@/components/App";
import opening from "@/data/opening.json";
import type { Opening } from "@/lib/sheet";
import { signResult } from "@/server/find";

// Signatures depend on this server's key, which is only there when it runs.
export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Merit: look things up", description: "Show Merit three answers you know. It finds services on Produck, tests them on your answers, and gives you the one that gets them right, ready to call." };

export default function Lookup() {
  const list = opening as unknown as Opening;
  const results = list.results.map((r) => (r && process.env.PRODUCK_API_KEY ? signResult(r) : r));
  return <App opening={{ ...list, results }} />;
}
