import { Stage } from "@/components/Stage";
import saved from "@/data/show.json";
import { Failed, inMemory } from "@/public/understudy.mjs";
import { perform, type Kept } from "@/lib/show";

/** The first scene is drawn from the replies that ship with the page, so it is never empty. The live one replaces it. */
export default async function Home() {
  const first = await perform({ city: "Mumbai", pulled: [], ask: async () => { throw new Failed("wasn't asked yet"); }, keep: inMemory(), saved: saved as unknown as Kept, resting: true });
  // Why nobody was asked yet is our business, not the reader's.
  const quiet = <P extends { why: string[] } | null>(part: P): P => part && { ...part, why: [] };
  return <Stage first={{ ...first, place: quiet(first.place), rate: quiet(first.rate) }} />;
}
