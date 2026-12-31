# Merit

**See your own app lose a service, and then keep going. One command, nothing to change, and your key stays with you.**

[Try it](https://merit-theta-six.vercel.app), free and without an account. Built for the Produck Quackathon, 30 December 2026 to 1 January 2027. Theme: give your agents the best services for any task.

![The stage: Frankfurter is unplugged, a duck in a wig is on, and the price is still there](docs/stage.jpg)

```
curl -sSO https://merit-theta-six.vercel.app/merit.mjs
node merit.mjs try -- node app.mjs
```

```
Frankfurter is down
  as it is    BREAKS   stopped with: Error: no rate
  with Merit  GOES ON  CoinGecko stood in. Nairobi is in Kenya. 49 dollars there are 4588.39 rupees.

2 of 2 went on. As it is, 0 of 2.
```

That is a small program we didn't change, with Produck's address written into it. It took 7 seconds. In any other language, let the app read the address from a setting.

## What it does

[`merit.mjs`](public/merit.mjs) is one file with no dependencies. It stands between your app and Produck, on your computer only.

- **`try`** runs your app with each service it reads from down, as it is and with an understudy: another service on Produck that gave the same answers when we tested both. It ends with 0 only when every answer was right. `--all` breaks each service in seven ways.
- **`run`** keeps an understudy ready while your app runs. `--unplug exa` takes a service away, to see what happens.

**What it won't do.** During `try`, a call that could send, pay or change something is stopped before it leaves. During `run`, it goes through once and is never sent again. A stand-in that costs credits needs `--paid`. A search with an option we haven't tested gets no stand-in. Your key, your code and the replies are never stored or printed.

**With a coding agent,** in your project or in an empty folder:

```
Read https://merit-theta-six.vercel.app/add-a-backup.md and follow it for this project.
```

**Hosted, in JavaScript?** Put [`understudy.mjs`](public/understudy.mjs) and [`pairs.mjs`](public/pairs.mjs) next to the call. They also keep the last good reply, with its date, for when Produck itself is down.

## The stage

A duck costs $49, and the page shows its price in any city. Every service behind it has a plug. Pull one, and its understudy steps on. Pull Produck, and you get the last good reply and its date. Then **turn off your Wi-Fi**: the page goes on without any server, even after a reload. A city it has never seen gets no price.

## Who stands in for whom

| Job | Main | Understudy | Right when tested |
|---|---|---|---|
| Exchange rate | Frankfurter | CoinGecko | 12 of 12 agreed |
| Country of a city | Open-Meteo Geocoding | Wikipedia | 20 of 20, after a first round of 17 |
| Web search | Exa, Tavily or Firecrawl | Tavily, Firecrawl | 15 of 15 each |
| Say a text aloud | ElevenLabs | Deepgram | both spoke all 5 lines |
| Read a web page | Firecrawl, Tavily or Exa | Firecrawl, Tavily | 10 of 10 each, after a first round of 10 of 12 |
| Known holes in a package | OSV | **nobody** | an empty reply would look like "safe" |

## How it uses Produck

- **`search`** finds who could do a job. In an audition, Merit tries each of them on answers you already know, with no service named in advance. It picked the city pair by itself.
- **`execute`** makes every call. `merit.mjs` wraps your app's code there, so a stand-in answers inside the same run, in the main service's own shape, a few hundredths of a second later.
- **For agents,** over MCP at `https://merit-theta-six.vercel.app/mcp`: `understudy_for`, `audition` and `fill_list`.

## Does it hold?

Every number, and everything that went wrong, is on the [proof page](https://merit-theta-six.vercel.app/proof).

- **Two unchanged programs,** JavaScript and Python: both broke every time as they are, and went on with Merit. In all seven ways of failing: 13 of 13, against 0 of 13.
- **An app on paid services,** [`ask.mjs`](public/kit/ask.mjs), searches with Exa and reads with Firecrawl. In two live tries, one of two failures went on each time: Tavily could replace Firecrawl. Replacing Exa broke twice, once because our app looked at one page only, and once because Merit gave up on a slow service too soon. Both are fixed, and neither fix has been tried live yet. A search is harder to replace than a rate, because another service finds other pages.
- **Twelve agents** were asked for a backup that survives everything. With an earlier version of our workflow, 6 of 6 programs did. Without it, 1 of 6; the other five missed the same case, a stand-in that asks for 2 seconds. The middle run took 3.5 turns and 30 seconds, against 8.5 and 93.5.
- **What didn't work.** Merit began as a tool that fills in facts, and a plain agent was better at it. Our first workflow saved no time. An agent whose service fails often finds another by itself, sometimes a paid one; an app can't.

## What it can't do

- Promise that two services which agree are right.
- Help, in `run`, when Produck itself is down. The two-file way can, if the question was asked before.
- See what your app sends, pays or writes outside Produck. `try` runs it a few times, so it asks first.
- Give a time zone or a population when Wikipedia stands in for a map service. It tells you so.

## Run this project

Needs Node 22 or newer and pnpm.

```bash
pnpm install
cp .env.example .env.local   # add your Produck key
pnpm dev
pnpm test                    # 317 tests, no key needed
```

## Thanks

Ideas we learned from others in this hackathon: [Thousand Bad Days](https://github.com/sidlikesgrapess/thousand-bad-days) replays workflows on bad replies, [Still Stands](https://github.com/vignesh69420/still-stands) lets you knock a source out, [CrashTest](https://crashtest.fly.dev) gives a receipt for what it ran, and [PackTriage](https://github.com/Inward17/packtriage) does its whole job in one command. No code of theirs is in here.
