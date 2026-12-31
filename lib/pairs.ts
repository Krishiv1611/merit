import pairs from "@/data/pairs.json";

const SITE = "https://merit-theta-six.vercel.app";
/** Which jobs a pair was tested for, in the words people use, and the jobs that only sound like it. */
const WORDS: Record<string, [is: RegExp, isnt: RegExp]> = {
  "exchange rate": [/exchange|currenc|convert|conversion|forex|\bfx\b|\brates?\b|rupee|dollar|euro/i, /bitcoin|crypto|\bcoins?\b|token|interest|stock|share/i],
  "country of a city": [/countr|\bcit(y|ies)\b|geocod|coordinates|latitude/i, /compan|headquarter|weather|time ?zone|population|address|village/i],
  "web search": [/search|look up on the web|find pages/i, /image|video|news only/i],
  "say a text aloud": [/speech|voice|speak|\bsay\b|aloud|audio|\btts\b|narrat/i, /transcri|listen|recogni/i],
};

/** The tested stand-in for a route and a job, and how to use it. Never a guess: an untested pair is called untested. */
export function understudyFor(route: string, job: string) {
  const pair = pairs.find((p) => p.services.some((s) => s.route === route) && WORDS[p.job]![0].test(job) && !WORDS[p.job]![1].test(job));
  const main = pair?.services.find((s) => s.route === route);
  const standIn = pair?.services.find((s) => s.route !== route);
  if (!pair || !main || !standIn?.standsIn) {
    return {
      tested: false,
      why: pair ? `${standIn!.name} can't replace ${main!.name} fully. ${pair.limits}` : "Merit hasn't tested a stand-in for that route and that job.",
      next: "Don't guess. Use `audition` with three answers you know to find a candidate, then compare both on at least five inputs before you rely on it.",
      tested_jobs: pairs.map((p) => p.job),
    };
  }
  const about = (s: typeof main) => ({ name: s.name, route: s.route, watch_out: s.trap });
  return {
    tested: true, job: pair.job, main: about(main), standIn: about(standIn),
    agreed: `${pair.agreed} of ${pair.tried}`, meaning: pair.meaning, tested_at: pair.testedAt.slice(0, 10), costs_credits: !pair.free, limits: pair.limits,
    files: [`${SITE}/understudy.mjs`, `${SITE}/pairs.mjs`],
    use: `import { understudy, viaProduck, inFile } from "./understudy.mjs";
import { ${main.export}, ${standIn.export} } from "./pairs.mjs";
const ask = viaProduck({ key: process.env.PRODUCK_API_KEY, url: process.env.PRODUCK_URL });
const ${pair.call} = understudy({ main: ${main.export}(ask), standIn: ${standIn.export}(ask), valid: ${pair.valid}, keep: inFile("replies.json") });
const { value, by, service, at } = await ${pair.call}(${pair.example}); // value: ${pair.gives}. by: "main", "understudy" or "last good reply"`,
  };
}
