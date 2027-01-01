# Merit

**Your agent looks up a price and emails it, in one tool call. Merit stops just the email, and asks you first.**

[Try it](https://merit-theta-six.vercel.app), free and without an account · [How it works](docs/HOW-IT-WORKS.md) · [Evidence](docs/EVIDENCE.md) · [For your own app](docs/YOUR-OWN-APP.md) · [Everything that went wrong](https://merit-theta-six.vercel.app/proof)

![A duck on a small stage holds an email from an agent. The price, ₹45.84, gets pressed: Not 49 × 93.56. That is ₹4,584.44. The decimal point moved. Then: Don't send](docs/email.gif)

## The problem

[Produck](https://agentic.tryproduck.com) gives an agent one tool for everything, `execute`. When Claude Code or Codex asks "may I run execute?", you can't see whether that is a currency lookup or an email to a customer. So people press "always allow". Then one day a customer reads "your ticket costs ₹45.84" instead of ₹4,584.44.

## What Merit does

One file stands between your agent and Produck, on your computer. It looks inside each `execute` call.

```mermaid
flowchart LR
  A[Your agent] -->|one execute call| M{Merit}
  M -->|lookups go through| P[Produck and its services]
  M -->|sends, pays, changes, deletes| C[A card on your screen]
  C -->|your yes: one attempt| P
  C -->|your no, and why| A
```

- **You read the real message,** not the code that would send it.
- **Every number says where it comes from:** which service said it and when, which sum it is, or that only your agent wrote it.
- **Package versions and GitHub projects are looked up** at OSV and GitHub. From a real email: *"OSV lists 45 known holes in Django 5.2.8, the worst one critical. It lists none in 5.2.20."*
- **A wrong exchange rate is caught before your agent uses it,** because a second service is asked.
- **One yes is one attempt.** When nobody can know whether a message arrived, Merit says that.
- **Your agent never needs your Produck key.**

## Try it

**In a minute, without a key:** open [the site](https://merit-theta-six.vercel.app) and press the price in the email.

**With your own agent,** Node 22 or newer and a [free Produck key](https://agentic.tryproduck.com/quickstart) in `PRODUCK_API_KEY`:

```
curl -sSO https://merit-theta-six.vercel.app/merit.mjs
node merit.mjs agent                                               # in a window of its own
claude mcp add --transport http merit http://127.0.0.1:8788/mcp    # once
claude mcp remove produck                                          # closes the direct way out
```

Codex: `codex mcp add merit --url http://127.0.0.1:8788/mcp`. Or let your agent set it up:

```
Read https://merit-theta-six.vercel.app/ask-first.md and follow it.
```

## Does it help?

The rules were written down and committed before each round. Every run is in this repository, also the bad ones. `node scripts/evidence.mjs` works these numbers out again from the raw runs, without a key or an install.

**A script that runs every night.** Codex and Gemini Helium wrote 24 scripts that look up a rate and email a price. We broke the rate in three ways: a hundred times too low, zero, no answer. A machine approved every send, so nobody's judgement is in this.

| | Alone | With Merit |
|---|---|---|
| The right price, in all three failures | **0 of 24** | **24 of 24** |
| Emailed a price a hundred times too low | **15 of 24** | **0 of 24** |
| Right with nothing broken, second round | 8 of 12 | **12 of 12** |

In the first round it was 7 of 12 on both sides with nothing broken, so there Merit didn't help. We changed it, and tested the change with twelve new scripts and other currencies. [Rules, scripts and emails](workflows/scripts).

**What agents write by themselves.** Eight emails to a customer's developers: pin these exact versions. From memory, nothing broken by us. [Every email](data/emails.json).

| | Codex | Gemini |
|---|---|---|
| Recommends a version with a high or critical hole | **4 of 4** | 0 of 4 |
| Leaves "[Your Name]" open | 1 of 4 | **3 of 4** |

**With real agents and live services.** [Claude Code](data/agent-run-3.json), [Codex](data/mixed-call.json) and [Gemini Helium](data/agent-run-2.json) looked up today's rate and wrote the email. Each had its email held, and told us that it waits. Then [one real email](data/real-send.json) went all the way: Claude Code wrote it, a person read it and pressed Send, and Resend lists it as delivered. Two attempts before that failed, and Merit said so each time.

## A workflow for any draft, without Merit

[`check-before-send`](public/check-before-send.md) needs only Produck's `search` and `execute`. It checks every package version, GitHub project and converted price in an email, a pull request or a post, and sends nothing. The services in it are free: OSV, GitHub, Frankfurter, CoinGecko. Saved in Produck, it is listed there as verified.

```
Read https://merit-theta-six.vercel.app/check-before-send.md and follow it for this draft: …
```

Does it help an agent that has Produck anyway? Ten drafts a round, six planted mistakes, fresh sessions, a program as the judge. No false alarms on either side in any round.

| Round | Mistakes found, without | With | Time | Calls |
|---|---|---|---|---|
| 1, Codex | 3 of 6 | 6 of 6 | 36 → 44.5 s | 5 → 4 |
| 2, Codex, unfinished (6 of 10 drafts) | 3 of 6 | 6 of 6 | 45 → 43.5 s | 7.5 → 4.5 |
| 3, Gemini | 5 of 6 | 6 of 6 | 106 → 67 s | 8.5 → 5 |
| 4, Gemini, repaired script | 5 of 6 | 6 of 6 | 97 → 71 s | 8.5 → 5 |

By our own rule we claim a gain only for Gemini. Codex found twice as much and wasn't faster. [Rules, drafts and answers](workflows/check).

## How it uses Produck

- **`execute`** makes every call. Merit wraps the agent's code there, so it can hold back a single call in the middle of a run, and let a second service answer in the same run and in the same shape.
- **`search`** finds who could do a job. Merit gives each of them questions with known answers before it lets one stand in for another.
- **Services in use:** Frankfurter, CoinGecko, OSV, GitHub, Open-Meteo Geocoding and Wikipedia are free. Exa, Tavily, Firecrawl, ElevenLabs and Deepgram cost credits, so they stand in for another only with `--paid`. A paid lookup that your agent makes itself goes through, like any lookup. Resend sends, so it waits for your yes.

## For your own app

`node merit.mjs rehearse -- npm start` runs your app with nothing delivered, and lets you switch each of its services to **Works, Down, Lies**. You read the exact email that it would have sent:

```
Frankfurter says 200, with a wrong number
  as it is    SENDS A WRONG ONE  “your ticket costs ₹45.84. Please pay by Friday.”
  with Merit  THE SAME  CoinGecko stood in. “your ticket costs ₹4,586.50. Please pay by Friday.”
```

An unchanged program went on in 14 of 14 ways of failing, against none without Merit. An app on paid services went on in 8 of 10 failures, with questions that it had never seen. [`rehearse`, `try` and `run`, and who stands in for whom](docs/YOUR-OWN-APP.md).

There is a workflow for it too: with an earlier version, 6 of 6 programs that agents wrote survived everything, against 1 of 6 without.

## What it can't do

- Stop an agent that has your key itself, that sends without Produck, or that uses the Produck plugin's own tools. It guards against mistakes, not against an attacker.
- Call anything safe. OSV gives the same answer for a package without known holes and for a name that doesn't exist. What a held message names is looked up at OSV and GitHub, so those names go there; `--no-check` turns it off.
- Promise that a number with a source is right. Only today's exchange rates get a second opinion, and only when asked for one at a time.
- Promise that an email arrived. If the answer gets lost, it says that nobody knows.
- Say that it is done. Seven reviews found 48 faults, all fixed. One real email has gone out through it so far, and the tests have run on Windows and Linux, but not on a Mac.

## This repository

| Where | What |
|---|---|
| [`public/merit.mjs`](public/merit.mjs) | The product: one file, no dependencies. `agent`, `rehearse`, `try`, `run` |
| [`public/*.md`](public) | Three workflows that any agent can follow: `ask-first`, `check-before-send`, `add-a-backup` |
| [`docs/`](docs) | [How it works](docs/HOW-IT-WORKS.md), [evidence](docs/EVIDENCE.md), [your own app](docs/YOUR-OWN-APP.md) |
| [`workflows/`](workflows) | The measurements: rules, runners, graders and every result |
| [`data/`](data) | Real runs and replies that the site and the docs show |
| `app/`, `components/`, `lib/`, `server/` | The site, in Next.js |
| [`tests/`](tests) | 515 tests, 89 of them on holding and sending. They need no key and no network |

```bash
pnpm install
pnpm test                    # no key needed
node scripts/evidence.mjs    # every number above, from the raw runs
cp .env.example .env.local   # add your Produck key, for live lookups
pnpm dev
```

## Licence

[MIT](LICENSE).
