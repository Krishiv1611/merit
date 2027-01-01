# Merit

**Your agent looks up a price and emails it, in one tool call. Merit stops just the email, and asks you first.**

[Try it](https://merit-theta-six.vercel.app), free and without an account. Built for the Produck Quackathon, 30 December 2026 to 1 January 2027. Theme: give your agents the best services for any task.

![An email from an agent. The price, ₹45.84, was pressed. Below it: Not 49 × 93.56. That is ₹4,584.44. The decimal point moved](docs/email.jpg)

Produck gives an agent one tool for everything, `execute`. When Claude Code or Codex asks "may I run execute?", you can't see whether that is a currency lookup or an email to a customer. Merit looks inside.

```
curl -sSO https://merit-theta-six.vercel.app/merit.mjs
node merit.mjs agent                                                       # in a window of its own
claude mcp add --transport http merit http://127.0.0.1:8788/mcp            # once
claude mcp remove produck                                                  # the direct way out
```

- **Lookups go through. Whatever would send, pay, change or delete something waits for you,** on a page, as the message it is: who gets it, what it says, where its links really go.
- **Every number says where it comes from:** "49 × 93.56. Frankfurter said 93.56, just now. CoinGecko agrees." Or: "Your agent wrote this. Merit saw no service say it." No model decides that.
- **One yes, one attempt.** Merit sends exactly what you saw. If the answer gets lost, it says that nobody knows, and doesn't try again.
- **Your agent never needs your key.** Merit keeps it.

With an agent doing the setup: `Read https://merit-theta-six.vercel.app/ask-first.md and follow it.`

## And when it's the service that lies?

Then your agent or your app does everything right, and still sends the wrong price. Rehearse your own app, with nothing delivered:

```
node merit.mjs rehearse -- npm start
```

A page opens with a switch for each service your app uses: **Works, Down, Lies**. For a program that ends by itself, `--check` does it all in one go. This is what it printed for [`ticket.mjs`](public/kit/ticket.mjs), which emails a price and trusts its rate service:

```
Frankfurter says 200, with a wrong number
  as it is    SENDS A WRONG ONE  “your ticket costs ₹45.84. Please pay by Friday.”
  with Merit  THE SAME  CoinGecko stood in. “your ticket costs ₹4,586.50. Please pay by Friday.”
```

Nothing in your project changes, and your key goes to Produck only, never to us.

## What it does

[`merit.mjs`](public/merit.mjs) is one file with no dependencies. It stands between your agent or app and Produck, on your computer only.

- **`agent`** holds back what your coding agent would send, until you say yes.
- **`rehearse`** runs your app with nothing delivered, and shows the exact email next to the right one. An email counts as right only if it goes to the same people, once, with the same words, and its numbers changed by exactly as much as the rate did.
- **`try`** does the same for what an app prints or shows. It runs it with each service it reads from down, as it is and with an understudy: another service on Produck that gave the same answers when we tested both. It ends with 0 only when every answer was right. `--all` breaks each service in seven ways, and makes a rate lie.
- **`run`** keeps an understudy ready while your app runs, and asks for a second opinion on every exchange rate. `--unplug exa` takes a service away, to see what happens.

**A rate gets a second opinion.** Two services within 3% of each other: your app gets the first one. Further apart, and exactly one is impossible (more than double or less than half of a dated table): it gets the other one. In every other case it gets an error, not a guess. Only rates are checked like this, because there we can tell.

**What it won't do.** During `rehearse` and `try`, a Produck call that could send, pay or change something is stopped before it leaves. While rehearsing a Node program, so is what it sends by itself. During `run`, it goes through once and is never sent again. A stand-in that costs credits needs `--paid`. A search with an option we haven't tested gets no stand-in. Your key is never printed, and nothing is written to disk. `agent` keeps the messages it holds, and numbers from replies for 30 minutes, in memory.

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

- **A real agent:** Codex, asked for today's rate and an email with the price, went through Merit. It looked up the rate, its email was held, and it told us that it waits. Nothing was sent. The whole record: [data/agent-run.json](data/agent-run.json). 39 tests try to get something out, double a yes, or hide something in an email.
- **A program that sends email:** as it is, it would have sent ₹45.84 instead of ₹4,584.44 while the service said 200 OK. With Merit it was the right email, both with a wrong rate and with none.
- **Two unchanged programs,** JavaScript and Python: both broke every time as they are, and went on with Merit. In every way of failing: 14 of 14, against 0 of 14.
- **An app on paid services,** [`ask.mjs`](public/kit/ask.mjs), searches with Exa and reads with Firecrawl. In two live tries, one of two failures went on each time: Tavily could replace Firecrawl. Replacing Exa broke twice, once because our app looked at one page only, and once because Merit gave up on a slow service too soon. Both are fixed, and neither fix has been tried live yet. A search is harder to replace than a rate, because another service finds other pages.
- **Twelve agents** were asked for a backup that survives everything. With an earlier version of our workflow, 6 of 6 programs did. Without it, 1 of 6; the other five missed the same case, a stand-in that asks for 2 seconds. The middle run took 3.5 turns and 30 seconds, against 8.5 and 93.5.
- **What didn't work.** Merit began as a tool that fills in facts, and a plain agent was better at it. Our first workflow saved no time. An agent whose service fails often finds another by itself, sometimes a paid one; an app can't.

## What it can't do

- Stop an agent that has your key itself, that sends without Produck, or that uses the Produck plugin's own tools. `agent` guards against mistakes, not against an attacker.
- Promise that two services which agree are right, or that a number with a source is the right number.
- Help, in `run`, when Produck itself is down. The two-file way can, if the question was asked before.
- See everything your app does outside Produck. `rehearse` holds what a Node program sends, but not what it writes to a database or a file, nor what a Python program sends by itself. `try` holds Produck calls only. Both run your app a few times, so they ask first.
- Correct a rate that is a little wrong. If two services differ by 20%, your app gets an error.
- Give a time zone or a population when Wikipedia stands in for a map service. It tells you so.

## Run this project

Needs Node 22 or newer and pnpm.

```bash
pnpm install
cp .env.example .env.local   # add your Produck key
pnpm dev
pnpm test                    # 418 tests, no key needed
```

## Thanks

Ideas we learned from others in this hackathon: [Thousand Bad Days](https://github.com/sidlikesgrapess/thousand-bad-days) replays workflows on bad replies, [Still Stands](https://github.com/vignesh69420/still-stands) lets you knock a source out, [CrashTest](https://crashtest.fly.dev) gives a receipt for what it ran, and [PackTriage](https://github.com/Inward17/packtriage) does its whole job in one command. Outside it, ActionProxy, Cordon, mcp-gatekeeper and PrivacyFence hold back an agent's tool calls; they judge a whole call, and Merit looks inside one. No code of theirs is in here.
