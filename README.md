# Merit

**Your agent looks up a price and emails it, in one tool call. Merit stops just the email, and asks you first.**

[Try it](https://merit-theta-six.vercel.app), free and without an account. Built for the Produck Quackathon, 30 December 2026 to 1 January 2027. Theme: give your agents the best services for any task.

![A duck on a small stage holds an email from an agent. The price, ₹45.84, gets pressed: Not 49 × 93.56. That is ₹4,584.44. The decimal point moved. Then: Don't send](docs/email.gif)

Produck gives an agent one tool for everything, `execute`. When Claude Code or Codex asks "may I run execute?", you can't see whether that is a currency lookup or an email to a customer. Merit looks inside: lookups go through, and whatever would send, pay, change or delete something waits for your yes. You read the real message, see who said each number in it, and what OSV and GitHub know about every package version and project that it names.

```
curl -sSO https://merit-theta-six.vercel.app/merit.mjs
node merit.mjs agent                                               # in a window of its own
claude mcp add --transport http merit http://127.0.0.1:8788/mcp    # once
claude mcp remove produck                                          # closes the direct way out
```

Codex: `codex mcp add merit --url http://127.0.0.1:8788/mcp`. Or let your agent set it up: `Read https://merit-theta-six.vercel.app/ask-first.md and follow it.`

## What agents send by themselves

We asked Codex and Gemini Helium for eight emails to a customer's developers: pin these exact versions. From memory, nothing broken by us. [Every email](data/emails.json).

| | Codex | Gemini |
|---|---|---|
| Recommends a version with a high or critical hole | **4 of 4** | 0 of 4 |
| Leaves "[Your Name]" open | 1 of 4 | **3 of 4** |

On Merit's card, one of them reads: *"OSV lists 45 known holes in Django 5.2.8, the worst one critical. It lists none in 5.2.20."*

## Does it help?

Codex and Gemini Helium wrote 24 scripts that look up a rate and email a price every night. We broke the rate in three ways: a hundred times too low, zero, no answer. With Merit, a machine approved every send, so nobody's judgement is in this.

| | Alone | With Merit |
|---|---|---|
| The right price, in all three failures | **0 of 24** | **24 of 24** |
| Emailed a price a hundred times too low | **15 of 24** | **0 of 24** |
| Right with nothing broken, second round | 8 of 12 | **12 of 12** |

There were two rounds of twelve. In the first, it was 7 of 12 on both sides with nothing broken: many scripts insist on today's date, and Frankfurter had already dated its rate tomorrow. We changed Merit, and tested that with twelve new scripts and other currencies. [The rules, written before each round, every script and every email](workflows/scripts).

An agent that is watching notices such a rate. Codex did, three times out of three, [and emailed the customer its doubts anyway](workflows/scripts/pilot.json).

## For any draft, without Merit: `check-before-send`

[A workflow](public/check-before-send.md) that needs only Produck's `search` and `execute`. It checks package versions, GitHub projects and converted prices in an email, a pull request or a post, at OSV, GitHub, Frankfurter and CoinGecko, and a price on a web page with Firecrawl or Tavily. It sends nothing.

```
Read https://merit-theta-six.vercel.app/check-before-send.md and follow it for this draft: …
```

Does it help an agent that has Produck anyway? Ten drafts, six planted mistakes, fresh sessions, rules written first. Gemini Helium: **6 of 6 found, against 5 of 6 without it, in 67 seconds instead of 106, with 5 calls instead of 8.5.** No false alarms on either side. Codex found 6 of 6 against 3 of 6, but wasn't faster, so by our own rule we claim no lift there. A second round with Codex is unfinished: it reached its usage limit. [The rules, every draft and every answer](workflows/check).

## What it can't do

- Stop an agent that has your key itself, that sends without Produck, or that uses the Produck plugin's own tools. It guards against mistakes, not against an attacker.
- Call anything safe. OSV gives the same answer for a package without known holes and for a name that doesn't exist. What a held message names is looked up at OSV and GitHub, so those names go there; `--no-check` turns it off.
- Promise that a number with a source is right. Only today's exchange rates get a second opinion, and only when asked for one at a time.
- Promise that an email arrived. It makes one attempt per yes. If the answer gets lost, it says that nobody knows.
- Say that it is done: seven reviews found 48 faults in it, all fixed. Nobody has pressed Send with a real account yet, Claude Code hasn't been tried through it, and the tests have only run on Windows.

Everything that went wrong is on the [proof page](https://merit-theta-six.vercel.app/proof).

---

## More of it: what would your own app send on a bad day?

`node merit.mjs rehearse -- npm start` runs your app with nothing delivered, and opens a page with a switch for each service it uses: **Works, Down, Lies**. For a program that ends by itself, `--check` does it all in one go. This is what it printed for [`ticket.mjs`](public/kit/ticket.mjs):

```
Frankfurter says 200, with a wrong number
  as it is    SENDS A WRONG ONE  “your ticket costs ₹45.84. Please pay by Friday.”
  with Merit  THE SAME  CoinGecko stood in. “your ticket costs ₹4,586.50. Please pay by Friday.”
```

Try it on our [second page](https://merit-theta-six.vercel.app/rehearse).

## What it does

[`merit.mjs`](public/merit.mjs) is one file with no dependencies. It stands between your agent or app and Produck, on your computer only.

- **`agent`** holds back what your coding agent would send, until you say yes.
- **`rehearse`** runs your app with nothing delivered, and shows the exact email next to the right one. An email counts as right only if it goes to the same people, once, with the same words, and its numbers changed by exactly as much as the rate did.
- **`try`** does the same for what an app prints or shows. It runs it with each service it reads from down, as it is and with an understudy: another service on Produck that gave the same answers when we tested both. It ends with 0 only when every answer was right. `--all` breaks each service in seven ways, and makes a rate lie.
- **`run`** keeps an understudy ready while your app runs, and asks for a second opinion on today's exchange rates. `--unplug exa` takes a service away, to see what happens.

**A rate gets a second opinion.** Two services within 3% of each other: your app gets the first one. Further apart, and exactly one is impossible (more than double or less than half of a dated table): it gets the other one. In every other case it gets an error, not a guess. For another day or a whole list nobody else is asked, and only what can't be right is held back. Only rates are checked like this, because there we can tell.

**What it won't do.** During `rehearse` and `try`, a Produck call that could send, pay or change something is stopped before it leaves. While rehearsing a Node program, so is what it sends by itself. During `run`, it goes through once and is never sent again. A stand-in that costs credits needs `--paid`. A search with an option we haven't tested gets no stand-in. Your key is never printed, and nothing is written to disk. `agent` keeps the messages it holds, and numbers from replies for 30 minutes, in memory.

**With a coding agent,** in your project or in an empty folder:

```
Read https://merit-theta-six.vercel.app/add-a-backup.md and follow it for this project.
```

**Hosted, in JavaScript?** Put [`understudy.mjs`](public/understudy.mjs) and [`pairs.mjs`](public/pairs.mjs) next to the call. They also keep the last good reply, with its date, for when Produck itself is down.

## The stage

On the [second page](https://merit-theta-six.vercel.app/rehearse), a duck costs $49, and the page shows its price in any city. Every service behind it has a plug. Pull one, and its understudy steps on. Pull Produck, and you get the last good reply and its date. Then **turn off your Wi-Fi**: the page goes on without any server, even after a reload. A city it has never seen gets no price.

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

- **Two real agents:** [Codex](data/mixed-call.json) and [Gemini Helium](data/agent-run-2.json), asked for today's rate and an email with the price, went through Merit. Each looked up the rate, had its email held, and told us that it waits. Nothing was sent. 88 tests try to get something out, double a yes, hide something in an email, or make the card say something untrue.
- **A program that sends email:** as it is, it would have sent ₹45.84 instead of ₹4,584.44 while the service said 200 OK. With Merit it was the right email, both with a wrong rate and with none.
- **Two unchanged programs,** JavaScript and Python: both broke every time as they are, and went on with Merit. In every way of failing: 14 of 14, against 0 of 14.
- **An app on paid services,** [`ask.mjs`](public/kit/ask.mjs), searches with Exa and reads with Firecrawl. With five questions it had never seen, it went on in 8 of 10 failures with Merit, live, and in none without. Before we wrote the app anew, it was 2 of 5: Merit's stand-in was there, but the app picked the wrong sentence from its pages. [Every round](workflows/ask).
- **Twelve agents** were asked for a backup that survives everything. With an earlier version of our workflow, 6 of 6 programs did. Without it, 1 of 6; the other five missed the same case, a stand-in that asks for 2 seconds. The middle run took 3.5 turns and 30 seconds, against 8.5 and 93.5.
- **What didn't work at first.** Our workflow made Codex better, but not faster; the next round, with Gemini, was faster too. Merit didn't help on a day when nothing broke; now it does, 12 of 12 against 8. Our first workflow saved no time, and filling in facts was a job that a plain agent did better, so we dropped both. [What each one changed](https://merit-theta-six.vercel.app/proof).

## What the rest can't do

- Promise that two services which agree are right.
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
pnpm test                    # 511 tests, no key needed
```

## Thanks

Ideas we learned from others in this hackathon: [Thousand Bad Days](https://github.com/sidlikesgrapess/thousand-bad-days) replays workflows on bad replies, [Still Stands](https://github.com/vignesh69420/still-stands) lets you knock a source out, [CrashTest](https://crashtest.fly.dev) gives a receipt for what it ran, and [PackTriage](https://github.com/Inward17/packtriage) does its whole job in one command. Outside it, ActionProxy, Cordon, mcp-gatekeeper and PrivacyFence hold back an agent's tool calls; they judge a whole call, and Merit looks inside one. No code of theirs is in here.
