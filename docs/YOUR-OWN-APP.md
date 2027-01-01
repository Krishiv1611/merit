# For your own app

Your app sends emails or shows prices, and its services fail on some days. `merit.mjs` shows what happens then, without changing your code. Node 22 or newer, and your Produck key in `PRODUCK_API_KEY`.

```
curl -sSO https://merit-theta-six.vercel.app/merit.mjs
```

Or give this to a coding agent, in your project or in an empty folder:

```
Read https://merit-theta-six.vercel.app/add-a-backup.md and follow it for this project.
```

## Three ways

| Command | For | It ends with 0 when |
|---|---|---|
| `node merit.mjs rehearse -- npm start` | An app that sends. Opens a page with a switch for each service: **Works, Down, Lies**. Nothing is delivered | `--check` does it all in one go: every email was right |
| `node merit.mjs try -- node app.mjs` | An app that prints or shows something. Takes each service away in turn, as it is and with a stand-in | every answer was right |
| `node merit.mjs run -- npm start` | Keeping a stand-in ready while your app runs | |

An email counts as right only if it goes to the same people, once, with the same words, and its numbers changed by exactly as much as the rate did.

`try --all` breaks each service in seven ways and makes a rate lie. `run --unplug exa` takes a service away, to see what happens.

**What it won't do.** During `rehearse` and `try`, a Produck call that could send, pay or change something is stopped before it leaves. While rehearsing a Node program, so is what it sends by itself. During `run`, such a call goes through once and is never sent again. A stand-in that costs credits needs `--paid`. A search with an option that we haven't tested gets no stand-in.

## Who stands in for whom

A pair is offered only if both gave the same answers, or each gave right ones, when we tested them.

| Job | Main | Stand-in | Right when tested |
|---|---|---|---|
| Exchange rate | Frankfurter | CoinGecko | 12 of 12 agreed |
| Country of a city | Open-Meteo Geocoding | Wikipedia | 20 of 20, after a first round of 17 |
| Web search | Exa, Tavily or Firecrawl | Tavily, Firecrawl | 15 of 15 each |
| Say a text aloud | ElevenLabs | Deepgram | both spoke all 5 lines |
| Read a web page | Firecrawl, Tavily or Exa | Firecrawl, Tavily | 10 of 10 each, after a first round of 10 of 12 |
| Known holes in a package | OSV | **nobody** | an empty reply would look like "safe" |

The stand-in answers inside the same run and in the main service's own shape, so your app doesn't notice. Exchange rates also get [a second opinion](HOW-IT-WORKS.md#a-rate-gets-a-second-opinion) while nothing is broken.

## Hosted, in JavaScript

Put [`understudy.mjs`](../public/understudy.mjs) and [`pairs.mjs`](../public/pairs.mjs) next to the call. They also keep the last good reply, with its date, for when Produck itself is down.

## See it without installing anything

On the [second page](https://merit-theta-six.vercel.app/rehearse), a duck costs $49, and the page shows its price in any city. Every service behind it has a plug. Pull one, and its stand-in steps on. Pull Produck, and you get the last good reply and its date. Then turn off your Wi-Fi: the page goes on without any server, even after a reload. A city that it has never seen gets no price.

## For agents, over MCP

`https://merit-theta-six.vercel.app/mcp` has three tools: `understudy_for` names a tested stand-in, `audition` finds a service by questions whose answers you know, `fill_list` fills in a list.

## What it can't do

- Help, in `run`, when Produck itself is down. The two files can, if the question was asked before.
- See everything your app does outside Produck. `rehearse` holds what a Node program sends, but not what it writes to a database or a file, nor what a Python program sends by itself. `try` holds Produck calls only. Both run your app a few times, so they ask first.
- Correct a rate that is a little wrong. If two services differ by 20%, your app gets an error.
- Give a time zone or a population when Wikipedia stands in for a map service. It tells you so.
- Make a search as easy to replace as a rate. Another service finds other pages, and your app has to live with that. [What that took](../workflows/ask).
