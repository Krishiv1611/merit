import { PLUGS, type Plug, type Show } from "./show";

export const country = (code: string) => new Intl.DisplayNames("en", { type: "region" }).of(code) ?? code;
/** One time zone for everyone, so the server and the browser write the same words. */
export const when = (at: string) => `${new Date(at).toLocaleString("en-GB", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).replace(" at ", ", ")} IST`;
export const seconds = (ms: number) => `${(Math.max(ms, 100) / 1000).toFixed(1)} s`;

type Part = Show["place"] | Show["rate"];
export const by = (part: Part) => (part && "by" in part ? part.by : null);
/** They answered, and the answer was that there is no such thing. Not reaching them is something else. */
const unknown = (why: string[]) => why.some((w) => /doesn't know|answered 404|has no page|doesn't say/.test(w)) && !why.some((w) => /resting|can't be reached|couldn't be asked|no internet|our own server/.test(w));

/** What just happened on the stage, in one or two sentences. It never says more than we know. */
export function narrate(show: Show, pulled: Plug[]): string {
  const { place, rate, city } = show;
  const out = pulled.includes("produck");
  const resting = [place, rate].some((p) => p?.why.some((w) => w.includes("resting")));
  const why = [place, rate].flatMap((p) => p?.why ?? []);
  const nobody = why.some((w) => w.includes("no internet")) ? "You just unplugged the whole internet, so nobody can be asked." : why.some((w) => w.includes("our own server")) ? "Our own server can’t be reached, so nobody can be asked." : out ? "Produck is unplugged, so nobody can be asked." : resting ? "Live calls are resting: today’s limit is reached." : null;
  if ("error" in place) {
    if (/add the country/.test(place.error)) return `Several countries have a ${city}. Add the country, such as “Valencia, Spain”.`;
    if (unknown(place.why)) return `Nobody here knows a city called ${city}. So there is no price.`;
    return `${nobody ?? "Nobody could be reached just now."} There is no earlier reply for ${city}, so there is no price.`;
  }
  if (!show.currency) return `No price: ${country(place.value.code)} isn’t in our list of currencies.`;
  if (rate && "error" in rate) return `The city is known, but there is no rate for ${show.currency}, now or from earlier. So there is no price.`;
  const old = [place, rate].find((p) => by(p) === "last good reply");
  if (old && "at" in old) return `${nobody ?? `Nobody could ${old === place ? "find the city" : "give a rate"} just now, understudy included. We didn’t plan that.`} This is the last good reply, from ${when(old.at)}.`;
  const on = ([["place", place], ["rate", rate]] as const).flatMap(([id, p]) => {
    if (!p || !("by" in p) || p.by !== "understudy") return [];
    const { main } = PLUGS.find((x) => x.id === id)!;
    return [pulled.includes(id) ? `${main} is unplugged. ${p.service} is on, in ${seconds(p.ms)}.` : `${p.why[0]}. We didn’t pull that one. ${p.service} is on.`];
  });
  if (on.length) return on.join(" ");
  if (pulled.includes("voice")) return "ElevenLabs is unplugged. Deepgram says hello instead.";
  if (pulled.includes("rate") && show.currency === "USD") return "They pay in dollars there, so nobody has to be asked for a rate.";
  return "Everyone is on. Go on, unplug something.";
}
