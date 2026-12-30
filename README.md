# Merit

**Give Merit three answers you know. It finds the API your agent can actually trust with that question, hands over a call that works, and fills in the rest.**

[Try it](https://merit-theta-six.vercel.app), free and without an account. Built for the Produck Quackathon, 30 December 2026 to 1 January 2027. Theme: give your agents the best services for any task.

An agent that needs a company's headquarters can choose from dozens of services. Some don't know, some are down, and some are wrong with great confidence. For Canva, one real service says Hannut, in Belgium. Merit doesn't rank services by reputation. It makes them audition, on answers you already know.

## Try it in 30 seconds

1. Open the site. *Headquarters city of a company* has a winner, and next to it is what another service got wrong.
2. Type a company the winner hasn't seen in **Try a company it hasn't seen**. It answers right away, without another search.
3. Type one that doesn't exist. The right answer is no answer.
4. Press **What is a currency code called?** or **What time zone is a city in?** Each question has a different winner.
5. Press **Copy as a file**. It runs in any project with a free Produck key.

## Use it from an agent

```bash
claude mcp add --transport http merit https://merit-theta-six.vercel.app/mcp
```

| Tool | Give it | You get |
|---|---|---|
| `audition` | A question and three answers you know | The service that got them right, a backup, who failed and what it said, and the winner as a call for Produck's `execute` and as a file for any project |
| `fill_list` | A list with blanks and three full rows | The blanks filled, each with its source, and whether two sources agree |

Two [workflows](workflows) for coding agents come with it: [replace a broken or paid lookup](workflows/replace-a-lookup.md), and [check that a repository is ready to submit](workflows/ready-to-submit.md).

We tested the second one in 12 runs, six with it and six without. It saved no time (middle run 34.5 seconds with it, 32 without). Read by hand, it helped find 16 of 18 planted problems instead of 14. Our automatic grader failed all 12, partly because the test itself had faults. [Every run, and what was wrong with the test](https://merit-theta-six.vercel.app/proof), is published, with the [full answers](workflows/lift/results.json).

## How it works

**The audition.** Merit asks Produck who could answer your question, reads what each route needs from its own description, and asks about the rows you know. Your answers teach it where a service keeps the answer, such as `results.0.timezone`, or "Headquarters" on a web page. Then every row is checked with a rule learned **only from the other rows**, so no row vouches for itself. One wrong answer and the service is out. Being down is never counted as wrong.

**A second source has to answer too.** Mentioning a value proves nothing: "opened a shop in Nairobi" is not a headquarters. A second source counts only from a place in its replies that gave the right answer for *every* row you know. If it then says something else, you see both: for Kochi, one service says Japan, and another says India.

| On screen | Means |
|---|---|
| Two sources | A second, independent source gave the same answer |
| One source | Nobody else could answer this |
| In doubt | A second source says something else, or the name means several things |
| Not found | No answer, with the reason. Merit never guesses |

**No service is named in the code.** Search `lib`, `server`, `components` and `app` for any of them. **No AI of ours fills in an answer or picks a service.** It has one optional job, suggesting known answers for you to check.

## How it uses Produck

| Tool | For |
|---|---|
| `search` | Finding services for the question, and for second sources; reading each route's fields; leaving out routes that need an account or do more than read |
| `execute` | Every call. Whole web pages, up to a megabyte, are read inside it, so only their facts travel |

## When things go wrong

| Problem | What happens |
|---|---|
| Produck says 200, but the service inside failed | Read as a failure |
| A free service says "wait 13 seconds" | Merit waits, for everyone at once, and asks it one thing at a time from then on. If it asks for more than a minute, it is left out |
| A call is lost | One service's problem. The others carry on |
| A page redirects | Followed only to the same name, and only if the page is about the right kind of thing |
| A page lists several meanings | No answer, and the reason. "Apple" is a fruit, so Merit tries "Apple (company)" |
| Two people ask for the same page | It is fetched once and kept for a day |
| An agent's list takes too long | It gets what is ready after 50 seconds, and a list of what isn't |
| Services that cost credits | Never called on our account. Produck can hold 25 credits for a day after each failed paid call, and a dozen of those once froze ours. With your own key they may be asked, and a paid call that failed is never repeated |

## How well it does

The first three lists were written by two AI models that never saw Merit, kept only where both agreed, and [saved before the first run](exam/blind.json). This is that first run, misses included, on free services only.

| List | Right | Wrong, shown as one source or in doubt | Wrong, with two sources | Not found | Made up, left blank |
|---|---|---|---|---|---|
| Companies: headquarters | 7 | 3 | **0** | 3 | 3 |
| Cities: time zone | 6 | 0 | **0** | 0 | 0 |
| Currency codes: name | 5 | 1 | **0** | 0 | 0 |
| Companies: website, headquarters, country, founded *(not blind: used while building)* | 27 | 1 | **0** | 0 | 4 |

Every miss is on the [proof page](https://merit-theta-six.vercel.app/proof), and every answer is in [`exam`](exam).

**Broken on purpose.** [`tests/faults.test.ts`](tests/faults.test.ts) breaks 192 replies, one at a time: lost, rate limited, missing, server error, empty, cut off, an error page, and an answer about something else. No wrong answer ends up with two sources. The first time it ran, one did, and we fixed the cause.

## What it can't do

- It needs three answers you know, and they can't all be the same.
- It fills short facts: places, websites, years, names. Not opinions or descriptions.
- Most company facts have one source, because few free services know them. Merit says so.
- An address can start with a building: for Apple it says "Apple Park". That is shown as one source.
- Two sources can agree and both be wrong.
- The free encyclopedia allows about ten pages in ten seconds, for everyone together. A long list has to wait.
- Up to 5 columns and 20 rows, and a daily limit for each visitor. Page facts are kept for a day so they can be reused. Calls on your own key are never kept.

## Run it

Needs Node 22 or newer and pnpm.

```bash
pnpm install
cp .env.example .env.local   # add your Produck key
pnpm dev
pnpm test
```

`FREE=1 pnpm exam --live` repeats the exams without spending credits.

## Others in this space

In this hackathon, [Still Stands](https://github.com/vignesh69420/still-stands) checks claims against live services, [Still True](https://github.com/sanjib292/still-true) checks what an agent believes against docs, and [Thousand Bad Days](https://github.com/sidlikesgrapess/thousand-bad-days) tests workflows on bad replies. Merit answers the question before those: which service to ask at all.
