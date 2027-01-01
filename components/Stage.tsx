"use client";
import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import pairs from "@/data/pairs.json";
import saved from "@/data/show.json";
import { by, country, narrate, seconds, when } from "@/lib/narrate";
import { getReady, inBrowser } from "@/lib/offline";
import { DOLLARS, money, perform as performHere, PLUGS, type Kept, type Plug, type Show } from "@/lib/show";
import { Failed } from "@/public/understudy.mjs";
import { Audition } from "./Audition";
import { Duck, PlugArt } from "./Duck";
import { Lying } from "./Email";
import { Rehearse } from "./Rehearse";
import { Take } from "./Take";

/** Cities with a recorded greeting. The recordings never say the price, because it changes. */
const VOICED = ["Mumbai", "Tokyo", "Nairobi", "Paris", "São Paulo"];
const slug = (city: string) => city.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/ /g, "-");
export function Stage({ first }: { first: Show }) {
  const [show, setShow] = useState(first);
  const [pulled, setPulled] = useState<Plug[]>([]);
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [live, setLive] = useState(false);
  const [ready, setReady] = useState(false);
  const [heard, setHeard] = useState("");
  /** The same as `pulled`, but up to date between two very quick clicks. */
  const plugs = useRef<Plug[]>([]);
  const turn = useRef(0);
  const sound = useRef<HTMLAudioElement | null>(null);

  const perform = async (city: string, out: Plug[]) => {
    const mine = ++turn.current;
    setBusy(true);
    try {
      const response = await fetch("/api/show", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ city, pulled: out }), signal: AbortSignal.timeout(25_000) });
      const next = await response.json();
      if (mine !== turn.current) return;
      if (!response.ok) throw new Error(next.error);
      setShow(next); setLive(true);
      const fresh = (part: Show["place"] | Show["rate"]) => part && "by" in part && part.by !== "last good reply" ? { value: part.value, service: part.service, at: part.at } : null;
      const [place, rate] = [fresh(next.place), fresh(next.rate)];
      if (place) await inBrowser.set(`place:${JSON.stringify(city)}`, place).catch(() => {});
      if (rate) await inBrowser.set(`rate:${JSON.stringify({ from: "USD", to: rate.value && "to" in rate.value ? rate.value.to : "" })}`, rate).catch(() => {});
    } catch {
      // No server and no Produck. The same file does the same thing here in the browser, with what it kept.
      const ask = async () => { throw new Failed(navigator.onLine ? "can't be asked: our own server is down" : "can't be asked: there is no internet"); };
      const here = await performHere({ city, pulled: [], ask, keep: inBrowser, saved: saved as unknown as Kept });
      if (mine === turn.current) { setShow(here); setLive(true); }
    } finally {
      if (mine === turn.current) setBusy(false);
    }
  };
  // The first scene is a saved one. Bring it up to date as soon as the page is open.
  useEffect(() => { void perform(first.city, []); }, [first.city]);
  const now = useRef(show.city);
  now.current = show.city;
  // Their own plug: the Wi-Fi. The scene changes the moment it goes, and again when it is back.
  useEffect(() => {
    const again = () => void perform(now.current, plugs.current);
    window.addEventListener("offline", again); window.addEventListener("online", again);
    void getReady("/rehearse", VOICED.flatMap((c) => ["elevenlabs", "deepgram"].map((v) => `/voices/${slug(c)}-${v}.mp3`))).then(setReady);
    return () => { window.removeEventListener("offline", again); window.removeEventListener("online", again); };
  }, []);

  const speak = (out: Plug[], city = show.city) => {
    if (!VOICED.includes(city)) { sound.current?.pause(); setHeard(`There is no recording for ${city}.`); return; }
    const name = out.includes("voice") ? "Deepgram" : "ElevenLabs";
    sound.current?.pause();
    sound.current = new Audio(`/voices/${slug(city)}-${name.toLowerCase()}.mp3`);
    setHeard(`Recorded on 31 Dec, ${name}: “Good evening, ${city}. The show goes on.”`);
    void sound.current.play().catch(() => setHeard("Your browser didn't play the sound."));
  };
  const toggle = (id: Plug) => {
    const now = plugs.current;
    const next = now.includes(id) ? now.filter((x) => x !== id) : [...now, id];
    plugs.current = next;
    setPulled(next);
    if (id === "voice") return speak(next);
    void perform(show.city, next);
  };
  const go = (city: string) => { setTyped(""); setHeard(""); sound.current?.pause(); void perform(city, plugs.current); };
  const submit = (event: FormEvent) => { event.preventDefault(); if (typed.trim()) go(typed.trim()); };

  const { place, rate, price, currency } = show;
  const known = "by" in place ? place : null;
  const old = [place, rate].find((p) => by(p) === "last good reply");
  const standIn = [place, rate].some((p) => by(p) === "understudy");
  const where = known ? (known.value.city === country(known.value.code) ? known.value.city : `${known.value.city}, ${country(known.value.code)}`) : show.city;
  /** Who is really on for each job right now. */
  const on = (id: Plug): string => {
    if (id === "produck") return pulled.includes(id) ? "The last good reply" : "Produck";
    if (id === "voice") return pulled.includes(id) ? "Deepgram" : "ElevenLabs";
    const part = id === "place" ? place : rate;
    if (!part) return "Not needed here";
    return "by" in part ? (part.by === "last good reply" ? `${part.service}, earlier` : part.service) : "Nobody";
  };

  return (
    <div className="app">
      <header className="bar">
        <Link className="brand" href="/">Merit</Link>
        <nav aria-label="Pages"><Link href="/#agent">Your agent</Link><Link href="/proof">Proof</Link></nav>
      </header>
      <main className="theatre">
        <div className="intro">
          <h1>What would your app send on a bad day?</h1>
          <p>A service can be down, or wrong and still say 200 OK. Here you can try both, on our pages and on your own app.</p>
        </div>
        <Lying rate={rate} />
        <Rehearse />
        <h2 className="then" id="stage">Pull any plug. The show goes on.</h2>

        <section className="stage" aria-label="The stage" data-dark={pulled.includes("produck") || undefined} data-busy={busy || undefined}>
          <div className="curtain" aria-hidden="true" /><div className="curtain right" aria-hidden="true" />
          <div className="scene">
            <div className="actors">
              <Duck quiet={price === null || standIn || Boolean(old && live)} />
              {(standIn || (old && live)) && <div className="second" key={old ? "old" : "new"}><Duck wig paper={old ? "old" : ""} /></div>}
            </div>
            <div className="tag">
              <p>This duck costs {money(DOLLARS, "USD")}. In {where}, that&rsquo;s</p>
              <p className="price" key={`${price}${currency}`}>{price !== null && currency ? money(price, currency) : "no price"}</p>
              {old && "at" in old && <p className="stamp">Last good reply, {when(old.at)}</p>}
            </div>
          </div>
          <p className="says" role="status">{live ? narrate(show, pulled) : "Asking for today’s price…"}</p>
        </section>

        <div className="plugs" role="group" aria-label="Plugs">
          {PLUGS.map(({ id, job, main }) => {
            const out = pulled.includes(id);
            return (
              <button key={id} className="socket" data-big={id === "produck" || undefined} aria-pressed={out} onClick={() => toggle(id)}>
                <PlugArt out={out} />
                <span className="job">{job}</span>
                <span className="onnow">{out && <s>{main}</s>} {on(id)}</span>
                <span className="act">{out ? "Plug it back in" : "Unplug it"}</span>
              </button>
            );
          })}
        </div>
        <p className="hint honest">We cut the wire on our side. Voices are recorded. Every other answer is live, unless it has a date.</p>

        <div className="choose">
          <form onSubmit={submit}>
            <input value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="Try any city" aria-label="Try any city" maxLength={60} autoComplete="off" enterKeyHint="go" />
            <button className="primary" disabled={!typed.trim()}>Show price</button>
          </form>
          <div className="presets">
            {VOICED.map((city) => <button key={city} className="secondary" aria-pressed={known?.value.city === city} onClick={() => go(city)}>{city}</button>)}
            <button className="secondary" onClick={() => speak(pulled)}>Say hello</button>
          </div>
          <p className="hint" role="status">{heard}</p>
        </div>

        {ready && <p className="dare"><b>Those were our plugs. Now pull yours: turn off your Wi-Fi.</b> Then press a city, or reload this page.</p>}

        <Take />
        <details className="evidence">
          <summary>Show me the proof</summary>
          <Evidence show={show} />
        </details>
        <Audition />
        <footer className="foot"><p className="hint">Built for the Produck Quackathon. <a href="https://agentic.tryproduck.com">Produck</a> reaches every service here.</p></footer>
      </main>
    </div>
  );
}

/** Who answered, through which route, the arithmetic, and how often the two agreed when we tested them. */
function Evidence({ show }: { show: Show }) {
  const rows = ([["country of a city", show.place], ["exchange rate", show.rate]] as const).map(([job, part]) => {
    const pair = pairs.find((p) => p.job === job)!;
    const used = part && "by" in part ? pair.services.find((s) => s.name === part.service) : null;
    return { job, pair, part, used };
  });
  return (
    <div className="proofs">
      {rows.map(({ job, pair, part, used }) => (
        <div key={job}>
          <h3>{job === "exchange rate" ? "The rate" : "The city"}</h3>
          {!part ? <p>Nobody had to be asked.</p> : "error" in part ? <p>{part.error}</p> : (
            <>
              <p><b>{part.service}</b>{part.by === "last good reply" ? `, on ${when(part.at)}` : `, just now, in ${seconds(part.ms)}`}{used && <>, through <code>{used.route}</code></>}</p>
              {"rate" in part.value && <p>{DOLLARS} × {part.value.rate} = {(DOLLARS * part.value.rate).toFixed(2)} {part.value.to}</p>}
              {"lat" in part.value && <p>{part.value.city}, {country(part.value.code)}, at {part.value.lat.toFixed(2)}, {part.value.lon.toFixed(2)}</p>}
              {part.why.length > 0 && <p className="hint">{part.why.join(". ")}.</p>}
            </>
          )}
          <p className="hint">{pair.services.map((s) => s.name).join(" and ")} agreed on {pair.agreed} of {pair.tried} questions, written down first. {job === "country of a city" && "The round before that got 17 of 20. "}<Link href="/proof">Every result</Link></p>
        </div>
      ))}
    </div>
  );
}
