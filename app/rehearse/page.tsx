import type { Metadata } from "next";
import { Stage } from "@/components/Stage";
import saved from "@/data/show.json";
import { Failed, inMemory } from "@/public/understudy.mjs";
import { perform, type Kept } from "@/lib/show";

export const metadata: Metadata = { title: "Merit: what would your app send on a bad day?", description: "Run your own app with nothing delivered. Make a service lie or take it away, and read the email it would have sent." };

/** The first scene is drawn from the replies that ship with the page, so it is never empty. The live one replaces it. */
export default async function Rehearsal() {
  const first = await perform({ city: "Mumbai", pulled: [], ask: async () => { throw new Failed("wasn't asked yet"); }, keep: inMemory(), saved: saved as unknown as Kept, resting: true });
  // Why nobody was asked yet is our business, not the reader's.
  const quiet = <P extends { why: string[] } | null>(part: P): P => part && { ...part, why: [] };
  return <Stage first={{ ...first, place: quiet(first.place), rate: quiet(first.rate) }} />;
}
