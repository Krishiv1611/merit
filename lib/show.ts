import currencies from "@/data/currencies.json";
import reference from "@/data/reference-rates.json";
import { Failed, NobodyAnswered, understudy, type Answer, type Keep, type Kept as Entry, type Request, type Source } from "@/public/understudy.mjs";
import { coingecko, frankfurter, geocoding, validPlace, validRate, wikipedia } from "@/public/pairs.mjs";

/** The app on the stage: what a $49 duck costs where you are. Every service in it has an understudy. */
export const DOLLARS = 49;
export type Plug = "place" | "rate" | "voice" | "produck";
export const PLUGS: { id: Plug; job: string; main: string; standIn: string }[] = [
  { id: "place", job: "Finds the city", main: "Open-Meteo Geocoding", standIn: "Wikipedia" },
  { id: "rate", job: "Knows the rate", main: "Frankfurter", standIn: "CoinGecko" },
  { id: "voice", job: "Says hello", main: "ElevenLabs", standIn: "Deepgram" },
  { id: "produck", job: "Reaches them all", main: "Produck", standIn: "The last good reply" },
];
export type Place = { city: string; code: string; lat: number; lon: number };
export type Rate = { from: string; to: string; rate: number; observedAt: string };
type Part<V> = (Answer<V> & { ms: number }) | { error: string; why: string[]; ms: number };
export type Show = { city: string; place: Part<Place>; rate: Part<Rate> | null; price: number | null; currency: string | null };
/** Replies that ship with the page, so that the preset cities have a price even with everything down. */
export type Kept = Record<string, Entry>;
type Ask = (request: Request, signal?: AbortSignal) => Promise<any>;

const okRate = validRate(reference.rates);

/** What was kept: the newest of the live one and the one that ships with the page. */
const shelf = (part: string, keep: Keep, saved: Kept): Keep => ({
  get: async (key) => {
    const [live, shipped] = [await keep.get(`${part}:${key}`).catch(() => null), saved[`${part}:${key}`] ?? null];
    return live && shipped ? (live.at > shipped.at ? live : shipped) : (live ?? shipped);
  },
  set: (key, entry) => keep.set(`${part}:${key}`, entry),
});
const part = async <V>(run: () => Promise<Answer<V>>): Promise<Part<V>> => {
  const start = performance.now();
  const ms = () => Math.round(performance.now() - start);
  try { return { ...(await run()), ms: ms() }; }
  catch (error) {
    if (!(error instanceof NobodyAnswered)) throw error;
    return { error: error.message, why: error.why, ms: ms() };
  }
};

/** What the first service said after we moved its decimal point, and the rate that Merit lets through instead. */
export type Lie = { said: number | null; rate: Part<Rate> };
export async function lie({ ask, keep, saved, resting = false }: { ask: Ask; keep: Keep; saved: Kept; resting?: boolean }): Promise<Lie> {
  const reach: Ask = async (request, signal) => {
    if (resting) throw new Failed("wasn't asked: live calls are resting");
    return ask(request, signal);
  };
  const honest = frankfurter(reach);
  let said: number | null = null;
  const liar: typeof honest = { name: honest.name, get: async (input, signal) => { const v = await honest.get(input, signal); said = v.rate / 100; return { ...v, rate: said }; } };
  const rate = await part<Rate>(() => understudy<{ from: string; to: string }, Rate>({ main: liar, standIn: coingecko(reach), valid: okRate, keep: shelf("rate", keep, saved), timeoutMs: 3500, longestWaitSeconds: 4 })({ from: "USD", to: "INR" }));
  return { said, rate };
}

export async function perform({ city, pulled, ask, keep, saved, resting = false }: { city: string; pulled: Plug[]; ask: Ask; keep: Keep; saved: Kept; resting?: boolean }): Promise<Show> {
  const reach: Ask = async (request, signal) => {
    if (pulled.includes("produck")) throw new Failed("can't be reached: Produck is unplugged");
    if (resting) throw new Failed("wasn't asked: live calls are resting");
    return ask(request, signal);
  };
  const cut = <I, V>(plug: Plug, source: Source<I, V>): Source<I, V> => (pulled.includes(plug) ? { name: source.name, get: async () => { throw new Failed("is unplugged"); } } : source);

  const place = await part<Place>(() => understudy<string, Place>({ main: cut("place", geocoding(reach)), standIn: wikipedia(reach), valid: validPlace, keep: shelf("place", keep, saved), timeoutMs: 3500 })(city));
  if ("error" in place) return { city, place, rate: null, price: null, currency: null };
  const currency = (currencies as Record<string, string>)[place.value.code] ?? null;
  if (!currency || currency === "USD") return { city, place, rate: null, price: currency ? DOLLARS : null, currency };
  const rate = await part<Rate>(() => understudy<{ from: string; to: string }, Rate>({ main: cut("rate", frankfurter(reach)), standIn: coingecko(reach), valid: okRate, keep: shelf("rate", keep, saved), timeoutMs: 3500, longestWaitSeconds: 4 })({ from: "USD", to: currency }));
  return { city, place, rate, price: "error" in rate ? null : rate.value.rate * DOLLARS, currency };
}

export const money = (amount: number, currency: string) => {
  const digits = amount < 100 && !Number.isInteger(amount) ? 2 : 0;
  return new Intl.NumberFormat(currency === "INR" ? "en-IN" : "en-US", { style: "currency", currency, currencyDisplay: "narrowSymbol", minimumFractionDigits: digits, maximumFractionDigits: digits }).format(amount);
};
