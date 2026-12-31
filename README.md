# Merit

**Every service your app depends on gets a tested understudy. Pull any plug: the show goes on.**

[Try it](https://merit-theta-six.vercel.app), free and without an account. Built for the Produck Quackathon, 30 December 2026 to 1 January 2027. Theme: give your agents the best services for any task.

![The stage: Frankfurter is unplugged, a duck in a wig is on, and the price is still there](docs/stage.jpg)

Your app calls a service, and one day that service is down, busy, out of credits, or says 200 with an error inside. Merit puts three things behind that one call:

1. **an understudy**: another service on Produck that gave the same answers when we tested both,
2. **the last good reply**, with its date, for when nobody can be reached,
3. **an honest error**, instead of a guess.

## Try it in 30 seconds

1. A duck costs $49. The stage shows its price where you are: one service finds the city, one knows the rate, one says hello.
2. Pull a plug. Its understudy steps on, and the caption says who it is and how long it took.
3. Pull the big one, **Produck**. Now nobody can be asked, so you get the last good reply and its date.
4. Type a city that doesn't exist. The right price is no price.

We cut the wire on our side. The voices are recorded. Every other answer is live, unless it has a date.

## Give your app an understudy

Tell Claude Code or Codex, in your project:

```
Read https://merit-theta-six.vercel.app/add-a-backup.md and follow it for the Produck calls in this project.
```

Or by hand, with two files and nothing to install, [`understudy.mjs`](public/understudy.mjs) and [`pairs.mjs`](public/pairs.mjs):

```js
const ask = viaProduck({ key: process.env.PRODUCK_API_KEY });
const rate = understudy({ main: frankfurter(ask), standIn: coingecko(ask), keep: inFile("replies.json") });
const { value, by, service, at } = await rate({ from: "USD", to: "INR" });
```

Then break it on purpose: [`break.mjs`](public/break.mjs) stands between your program and Produck and fails one service in seven ways.

```
node break.mjs frankfurter coingecko -- node rate.mjs USD INR 49
```

| Job | Main and understudy | Agreed when tested |
|---|---|---|
| Exchange rate | Frankfurter, CoinGecko | 12 of 12 |
| Country of a city | Open-Meteo Geocoding, Wikipedia | 20 of 20, after a first round of 17 of 20 |
| Web search | Exa, Tavily (Exa can't replace Tavily: it sends no text) | 5 of 5 |
| Say a text aloud | ElevenLabs, Deepgram | both spoke all 5 lines |

## How it uses Produck

- **`search`** finds who could do a job. In an **audition**, Merit tries each of them on answers you already know, without any service named in advance. It picked the city pair above by itself. Press *Hold an audition now* to watch.
- **`execute`** makes every call: for the stage, the audition, and in your app through `viaProduck`.
- **For agents**, over MCP at `https://merit-theta-six.vercel.app/mcp`: `understudy_for` names a tested stand-in for a route, `audition` finds a candidate for anything else, and `fill_list` fills a list with blanks.

## When things go wrong

| Problem | What happens |
|---|---|
| Error, timeout, a reply cut off, or a 200 with a failure inside | The understudy goes on |
| An answer that can't be right: an upside-down rate, another currency, an old price | Treated as no answer |
| The last one in line says "wait 3 seconds" | Merit waits once, up to 5 seconds, then asks again |
| Produck itself is down | The last good reply for that same question, with its date |
| The question has no single answer: several countries have a Valencia | It asks for the country, and nobody else is tried |
| Nobody ever answered that question | An error that says why, for each service |
| Our visitor limit is reached | The stage goes on with dated replies |

Produck was briefly down several times while we were building this, as any router can be. One of those times, `understudy.mjs` had just been written, and said so correctly.

## Does it hold?

Every number is on the [proof page](https://merit-theta-six.vercel.app/proof), with everything that went wrong.

**Does the workflow help an agent?** Twelve runs, two programs, half with it. Rules and programs were committed before grading.

| Middle run | Without | With the workflow |
|---|---|---|
| Turns | 8.5 | **3.5** |
| Time to write the backup | 93.5 s | **30 s** |
| Cases survived, all runs together | 49 of 54 | **54 of 54** |

An agent without us writes a good backup too, in about 170 lines instead of 29. Five of those six gave up when the backup said "wait 2 seconds": Produck marks such a reply as an error, and the wait gets lost with it. The workflow side had our tool and files, which is the point of them. This measures writing, not proving, and it isn't a Produck replay.

**What didn't work.** Merit began as a tool that fills in facts. We tested it against a plain agent, and the plain agent won: 18 of 18 right in about 38 seconds, against 15 and 16 with Merit. So that left the front page. It is still at [/lookup](https://merit-theta-six.vercel.app/lookup). Our first workflow, [is my repo ready to submit](workflows/ready-to-submit.md), saved no time.

## What it can't do

- Stand in for anything that sends, pays, posts or deletes. That could happen twice.
- Promise that two services who agree are right.
- Help when Produck is down and the question is new.
- Make an understudy for every job. Four are tested so far.

## Run it

Needs Node 22 or newer and pnpm.

```bash
pnpm install
cp .env.example .env.local   # add your Produck key
pnpm dev
pnpm test                    # 266 tests, no key needed
```

## Others in this space

In this hackathon, [Still Stands](https://github.com/vignesh69420/still-stands) lets you knock a source out of its own claim check, and [Thousand Bad Days](https://github.com/sidlikesgrapess/thousand-bad-days) tests a workflow on bad replies before you trust it. Merit puts the backup into *your* app. If you use Thousand Bad Days to find the break, use this to mend it.
