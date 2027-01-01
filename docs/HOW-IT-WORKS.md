# How Merit works

For people and agents who want to know what really happens, and where in the code. Everything here is in one file, [`public/merit.mjs`](../public/merit.mjs). The names in `code` are its functions.

## One call, step by step

An agent writes one piece of code that looks up a rate and sends an email. Produck runs it as one `execute` call. To a permission prompt that is one yes or one no.

```mermaid
sequenceDiagram
  participant A as Your agent
  participant M as Merit, on your computer
  participant P as Produck
  participant Y as You
  A->>M: execute(look up the rate, then send the email)
  M->>P: the same code, with Merit's call around Produck's
  P->>P: the lookup runs, and a second service confirms the rate
  Note over P: At the email, Merit's call stops. Nothing was sent.
  P-->>M: what was looked up, and the email that would have gone out
  M-->>A: held, not sent. Ask for the decision later
  M->>Y: a card: the message, its numbers, its packages
  Y->>M: Send
  M->>P: exactly that message, once
  P-->>M: the answer of the service
  A->>M: merit_decision
  M-->>A: sent, or no and why, or nobody knows
```

1. **The agent talks to `http://127.0.0.1:8788/mcp`.** It sees Produck's own two tools, `search` and `execute`, and one more, `merit_decision`. It doesn't get your key; Merit adds it (`between`).
2. **The code is wrapped, not rewritten** (`wrap`). The agent's function gets a `produck` object whose `call` is ours (`inside`). The code has to be one whole expression. What can't be wrapped safely isn't run, and the agent is told so in words that it can act on.
3. **Each call is judged before it can leave** (`asksOnly`). See the next section.
4. **A held call ends the run.** The agent's code can't go on as if the email had been sent. It gets an id, and may ask for the decision.
5. **The card shows the request itself** (`toCard`): who gets it, the text, where each link really goes, and what is hidden in an HTML email.

## What counts as a lookup

Everything that isn't surely a lookup is held. A request goes through only if it is

- a `GET`, or
- one of the `POST` routes that we know to be reads (`READS`), and every field in it is one that we know (`ASKS`).

The second half matters. A scrape is a read, but a scrape with `actions` presses buttons on a page. A field that Merit doesn't know makes a call no lookup. Code that Merit can't read, batches, other methods and other addresses are refused.

## Where a number comes from

Merit remembers the numbers in replies for 30 minutes, in memory. For each number in a message, `sources` says one of these:

| It says | It means |
|---|---|
| CoinGecko said 93.6107, just now | That number was in that service's reply |
| 49 × 93.6107 | An amount from the message, times a rate that a service gave, for the right currencies |
| Not 49 × 93.56. That is ₹4,584.44. The decimal point moved | The amount and the rate are known, and the result doesn't fit |
| Your agent wrote this. Merit saw no service say it | It was in the agent's code, and nowhere else |
| No source found | Neither |

The only sum it knows is an amount times an exchange rate. So a right total of several prices has no source here, and the card says so. A source tells you who said a number, not that it is true. Code: [`public/sources.mjs`](../public/sources.mjs).

## Packages, projects and blanks

`claims` finds package versions and GitHub projects in the message, and `look` asks OSV and GitHub about them through Produck, six at most. The card is up already, and a yes doesn't wait for this. Rules, each with a test:

- It never says "safe". OSV answers the same for a clean package and a name that doesn't exist.
- One hole often has several records. Those that share a name are counted once: 73 records for Django 5.2.8 are 45 holes.
- A better version is named only after OSV was asked about that one too, and listed nothing.
- An odd reply with status 200 is no answer. Then the card says that the service couldn't be asked.
- Something that is hardly a package, such as "Booking 7.3.1", gets no sentence unless OSV knows a hole.

`blanks` finds what nobody filled in, such as `[Your Name]`. No model is asked for any of this. Code: [`public/claims.mjs`](../public/claims.mjs).

## A rate gets a second opinion

Only exchange rates are checked like this, because there we can tell. "Impossible" means more than double or less than half of a dated table in the file.

| First service | Second service | The agent gets |
|---|---|---|
| plausible | within 3% | the first one's rate |
| impossible | plausible | the second one's rate |
| plausible | impossible | the first one's rate, and the card says what the second said |
| more than 3% apart, both plausible or both impossible | | an error, not a guess |
| plausible | no answer | the first one's rate, and the card says that nobody confirmed it |
| impossible | no answer | an error |
| dated tomorrow | within 3% | the second one's rate, with today's date |

A rate from the second service carries the header `x-understudy`, so an agent can see it. Claude Code did, and looked up the first service's own rate before it wrote its email.

## After your yes

Exactly the message on the card is sent, in one attempt (`send`). It ends in one of these:

| Merit says | When |
|---|---|
| **Sent** | The service said yes |
| **Not sent** | You said no. The agent gets your reason, and may put a corrected one forward |
| **Not sent yet** | The service or Produck clearly refused. You may press Send again |
| **Unknown** | No clear answer: a timeout, a 5xx, a batch that was partly refused. Merit doesn't try again, and tells the agent not to |

An email to Resend gets an idempotency key. If you send the same one again after a lost answer, the key stays the same, so Resend won't deliver it twice. The same message doesn't get a second card, and the card warns you when you already sent it.

## Who can press Send

- The page listens on `127.0.0.1` only. Its address contains a secret of 32 random bytes, which is handed to your browser and not printed, because an agent may be able to read the terminal.
- A decision needs that secret and the right origin. Other websites are refused.
- The page runs only its own code, by a content security policy.
- Ids contain a part that is new after each start, so an old page can't approve something else.

This guards against mistakes. An agent with a shell on your computer and bad intentions has other ways.

## What is kept

Nothing is written to disk, except the page's address when you start it with `--no-open`. That file is removed at the end. Held messages and numbers from replies stay in memory. Your key is never printed.

## The site

A Next.js app in `app/`, `components/`, `lib/` and `server/`. The first page shows a real email by Codex and asks OSV live about it. Live runs are limited per visitor and in total ([`server/limit.ts`](../server/limit.ts)); with a Produck key of their own, people aren't held up by that. The key is used for that request only. `public/` holds the files that people download; `scripts/catalogue.mjs` puts the same source and claim code into `merit.mjs`, and a test fails when the copies differ.

## Where the tests are

| Question | Tests |
|---|---|
| Can anything get out without a yes, or twice? | [`tests/agent.test.ts`](../tests/agent.test.ts) |
| Is a source ever wrong? | [`tests/sources.test.ts`](../tests/sources.test.ts) |
| Does a sentence about a package ever say too much? | [`tests/claims.test.ts`](../tests/claims.test.ts) |
| Does a rehearsal ever deliver? | [`tests/rehearse.test.ts`](../tests/rehearse.test.ts), [`tests/address.test.ts`](../tests/address.test.ts) |
| Does an app go on when a service fails? | [`tests/try.test.ts`](../tests/try.test.ts), [`tests/understudy.test.ts`](../tests/understudy.test.ts) |

They run against [a small stand-in for Produck](../tests/fake-router.ts), so they need no key and no network.
