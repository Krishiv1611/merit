import pairs from "@/data/pairs.json";

const SITE = "https://merit-theta-six.vercel.app";
/** Which jobs a pair was tested for, in the words people use, and the jobs that only sound like it. */
const WORDS: Record<string, [is: RegExp, isnt: RegExp]> = {
  "exchange rate": [/exchange|currenc|convert|conversion|forex|\bfx\b|\brates?\b|rupee|dollar|euro/i, /bitcoin|crypto|\bcoins?\b|token|interest|stock|share/i],
  "country of a city": [/countr|\bcit(y|ies)\b|geocod|coordinates|latitude/i, /compan|headquarter|weather|time ?zone|population|address|village/i],
  "web search": [/search|look up on the web|find pages/i, /image|video|news only|company|place|map/i],
  "read a web page": [/read|scrap|extract|page|article|content|url|markdown/i, /search|screenshot|crawl|map|image|pdf/i],
  "say a text aloud": [/speech|voice|speak|\bsay\b|aloud|audio|\btts\b|narrat/i, /transcri|listen|recogni/i],
};

/** The tested stand-in for a route and a job, and how to use it. Never a guess: an untested pair is called untested. */
export function understudyFor(route: string, job: string) {
  const pair = pairs.find((p) => p.services.some((s) => s.route === route) && WORDS[p.job]![0].test(job) && !WORDS[p.job]![1].test(job));
  const main = pair?.services.find((s) => s.route === route);
  const [standIn, second] = pair?.services.filter((s) => s.route !== route && s.standsIn) ?? [];
  if (/^osv:/.test(route)) return { tested: false, why: "Nobody else on Produck knows this. An empty reply from a broken lookup looks just like \"no known holes\", so a guess would be dangerous.", next: "Let the app stop and say so. Never show \"safe\" when the lookup failed.", tested_jobs: pairs.map((p) => p.job) };
  if (!pair || !main || !standIn) {
    return {
      tested: false,
      why: pair ? `Nobody can replace ${main!.name} fully. ${pair.limits}` : "Merit hasn't tested a stand-in for that route and that job.",
      next: "Don't guess. Use `audition` with three answers you know to find a candidate, then compare both on at least five inputs before you rely on it.",
      tested_jobs: pairs.map((p) => p.job),
    };
  }
  const about = (s: typeof main) => ({ name: s.name, route: s.route, watch_out: s.trap });
  return {
    tested: true, job: pair.job, main: about(main), standIn: about(standIn), ...(second && { second: about(second) }),
    agreed: `${pair.agreed} of ${pair.tried}`, meaning: pair.meaning, tested_at: pair.testedAt.slice(0, 10), costs_credits: !pair.free, limits: pair.limits,
    try_it: `node merit.mjs try${pair.free ? "" : " --paid"} --yes -- <the command that runs your app>   (one file: ${SITE}/merit.mjs. It shows the app without and with the stand-in, and changes nothing)`,
    files: [`${SITE}/understudy.mjs`, `${SITE}/pairs.mjs`],
    use: `import { understudy, viaProduck, inFile } from "./understudy.mjs";
import { ${[main.export, standIn.export, ...("validFrom" in pair && pair.validFrom ? [pair.valid] : [])].join(", ")} } from "./pairs.mjs";
const ask = viaProduck({ key: process.env.PRODUCK_API_KEY, url: process.env.PRODUCK_URL });
const ${pair.call} = understudy({ main: ${main.export}(ask), standIn: ${standIn.export}(ask), valid: ${pair.valid}, keep: inFile("replies.json") });
const { value, by, service, at } = await ${pair.call}(${pair.example}); // value: ${pair.gives}. by: "main", "understudy" or "last good reply"`,
  };
}
