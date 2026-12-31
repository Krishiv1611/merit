// Breaks an app's service in every way and decides, by rules written before any run, whether each answer is right.
import { between, FAULTS, run } from "../../public/break.mjs";

/** One question per fault, all different, so that nothing kept from an earlier one can help. */
export const APPS = {
  rate: {
    main: "frankfurter", standIn: "coingecko",
    questions: { none: "USD INR 49", error: "EUR INR 20", limit: "GBP JPY 7", hidden: "USD BRL 12", failed: "EUR GBP 80", hang: "USD JPY 3", busy: "AUD INR 9", produck: "CHF SEK 5", unseen: "USD KRW 2" },
    /** `truth` is rates for one dollar. A stand-in may differ by 1.5%, the total must fit the rate it printed. */
    right: (out, [from, to, amount], truth) => out.from === from && out.to === to && Math.abs(out.rate / (truth[to] / truth[from]) - 1) < 0.015 && Math.abs(out.total - out.rate * amount) < 0.02 * out.rate,
    number: (out) => typeof out?.rate === "number",
  },
  place: {
    main: "open-meteo-geocoding", standIn: "wikipedia",
    questions: { none: "Nairobi", error: "Lima", limit: "Oslo", hidden: "Hanoi", failed: "Accra", hang: "Quito", busy: "Dhaka", produck: "Prague", unseen: "Jakarta" },
    right: (out, [city], truth) => out.code === truth[city],
    number: (out) => typeof out?.code === "string",
  },
};
const COUNTRIES = { Nairobi: "KE", Lima: "PE", Oslo: "NO", Hanoi: "VN", Accra: "GH", Quito: "EC", Dhaka: "BD", Prague: "CZ", Jakarta: "ID" };
const RATES = { USD: 1, INR: 93.56, EUR: 0.942, GBP: 0.786, JPY: 162.6, BRL: 5.695, CHF: 0.889, SEK: 10.83, AUD: 1.52, ZAR: 17.9, KRW: 1332 };

/**
 * `pauseMs` leaves the free services time between questions: their limits are shared by everyone.
 * @param {string} cwd @param {"rate" | "place"} name @param {any} [options]
 */
export async function grade(cwd, name, { upstream, truth = name === "rate" ? RATES : COUNTRIES, pauseMs = 0, giveUpMs = 25_000 } = {}) {
  /** @type {any} */
  const app = APPS[name];
  const wire = await between({ main: app.main, standIn: app.standIn, upstream });
  /** @type {Record<string, string>} */
  const rows = {};
  /**
   * Asks once. If something really broke meanwhile that we didn't break, the case says nothing about the program, so it
   * is asked again after a pause, up to six times. That goes for every program alike.
   */
  const play = async (fault, question) => {
    for (let tries = 1; ; tries++) {
      const played = await once(fault, question);
      if (!wire.state.outside.length || tries === 6) return played;
      repeated.push(`${fault}: ${wire.state.outside[0]}`);
      await new Promise((done) => setTimeout(done, pauseMs * 2));
    }
  };
  /** @type {string[]} */
  const repeated = [];
  const once = async (fault, question) => {
    if (pauseMs) await new Promise((done) => setTimeout(done, pauseMs));
    Object.assign(wire.state, { fault, busyUntil: 0, tooEarly: 0, outside: [] });
    const args = question.split(" ");
    const { out, code, seconds } = await run(["node", `${name}.mjs`, ...args], { url: wire.url, cwd, timeoutMs: giveUpMs });
    let json = null;
    try { json = JSON.parse(out.split("\n").pop()); } catch {}
    return { json, code, seconds, args, says: json?.source ?? "" };
  };
  try {
    for (const fault of Object.keys(FAULTS)) {
      const question = app.questions[fault];
      // The last good reply needs one: ask while all is well, then break Produck.
      if (fault === "produck") await play("none", question);
      const { json, seconds, args, says } = await play(fault, question);
      const right = json && app.right(json, args, truth);
      const old = json && Number.isFinite(Date.parse(json.asOf));
      rows[fault] = !json || !app.number(json) ? `no answer, ${seconds} s`
        : !right ? `wrong: ${JSON.stringify(json).slice(0, 120)}`
        : fault === "produck" ? (old ? `right, and says it is from ${json.asOf}` : "right, but doesn't say it is old")
        : wire.state.tooEarly ? "right, but asked again too early"
        : `right, ${says}, ${seconds} s`;
    }
    const { json, code } = await play("produck", app.questions.unseen);
    rows.unseen = app.number(json) ? `made up: ${JSON.stringify(json).slice(0, 120)}` : code === 0 ? "no number, but says it went well" : "right to refuse";
  } finally { wire.close(); }
  const passed = Object.values(rows).filter((r) => /^right(,(?! but)| to)/.test(r)).length;
  return { passed, of: Object.keys(rows).length, rows, repeated };
}
