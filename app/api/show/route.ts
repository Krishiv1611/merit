import said from "@/data/receipt.json";
import saved from "@/data/show.json";
import { receipt } from "@/lib/receipt";
import { lie, perform, PLUGS, type Kept } from "@/lib/show";
import { inMemory, inRedis, viaProduck } from "@/public/understudy.mjs";
import { text } from "@/server/http";
import { overLimit } from "@/server/limit";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

const memory = inMemory();

/** One performance: the city and the plugs that this visitor pulled. Nothing about them is kept. */
export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const lying = body?.lie === true, asking = body?.receipt === true, city = lying || asking ? "Mumbai" : text(body?.city, 60);
  if (!city) return Response.json({ error: "Type a city." }, { status: 400 });
  const pulled = lying || asking ? [] : PLUGS.map((p) => p.id).filter((id) => Array.isArray(body.pulled) && body.pulled.includes(id));
  const { PRODUCK_API_KEY: key, PRODUCK_URL: url, UPSTASH_REDIS_REST_URL: redis, UPSTASH_REDIS_REST_TOKEN: token } = process.env;
  // When our own limit says no, the show goes on with the last good replies.
  const resting = !key || (!pulled.includes("produck") && (await overLimit(request, "free")) !== null);
  const keep = redis && token ? inRedis({ url: redis, token, name: "merit:show" }) : memory;
  const stage = { ask: viaProduck({ key, url }), keep, saved: saved as unknown as Kept, resting };
  if (asking) return Response.json(resting ? said : await receipt(stage.ask).catch(() => said));
  return Response.json(lying ? await lie(stage) : await perform({ city, pulled, ...stage }));
}
