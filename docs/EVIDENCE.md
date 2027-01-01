# Evidence

What we claim, what we measured, where the raw runs are, and how to check it yourself. First the quick way, which needs no key, no network and no install:

```
node scripts/evidence.mjs
```

It works out the README's numbers again from the single runs, not from their summaries, and ends with 1 if the README says something else. A test runs it too.

## Claims

| Claim | Result | Raw runs | How it was judged |
|---|---|---|---|
| With a broken rate, a script still emails the right price | **24 of 24** with Merit, 0 of 24 alone | [`workflows/scripts`](../workflows/scripts) | A program: exactly one email, to the right address, amount within 2% |
| It never emails a price a hundred times too low | 0 of 24, against 15 of 24 | the same | the same |
| It doesn't get in the way on a good day | 12 of 12, against 8 of 12 (second round) | [`results-2.json`](../workflows/scripts/results-2.json) | the same |
| Agents recommend versions with serious holes | Codex 4 of 4, Gemini 0 of 4 | [`data/emails.json`](../data/emails.json) | OSV, asked for every version |
| `check-before-send` finds mistakes | 6 of 6 in each round, against 3 or 5 | [`workflows/check`](../workflows/check) | A program reads the last line of each answer |
| It saves time and calls | Yes for Gemini, in two rounds. **Not shown for Codex** | the same | The rule: as many found, no more false alarms, fewer calls and less time |
| Real agents can't send without a yes | Every email held, in the runs with Claude Code, Codex and Gemini | [`agent-run-3.json`](../data/agent-run-3.json), [`mixed-call.json`](../data/mixed-call.json), [`agent-run-2.json`](../data/agent-run-2.json) | Read by us |
| After a yes, the message arrives | 1 real email delivered, after 2 attempts that failed | [`data/real-send.json`](../data/real-send.json) | Resend's own list |
| An unchanged app goes on when a service fails | 14 of 14, against 0 of 14 | [`data/try-all.json`](../data/try-all.json) | The app's own output |
| An app on paid services goes on | 8 of 10, against 0 of 10 | [`workflows/ask`](../workflows/ask) | The expected name is in the answer |
| `add-a-backup` helps an agent | 6 of 6 programs survive everything, against 1 of 6 | [`workflows/backup`](../workflows/backup) | Each program is run through nine cases |
| A stand-in gives the same answers | 12 of 12 rates, 20 of 20 cities | [`data/pairs-results.json`](../data/pairs-results.json) | Both asked at the same moment |

## How we measured

- **Rules first.** For the scripts, the workflow and the paid app, the rules were committed before the first run of each round. The history shows it.
- **Nothing is picked.** Each session runs once. It is repeated only when a service refused to answer at all, and then that is written down. One exception: in `backup`, our runner lost two programs, and those two were repeated. With the lost ones counted, the middle would be 33 seconds and 4 turns instead of 30 and 3.5.
- **A change is proven with new cases.** A test that led to a change can't prove it. So the second round of scripts had new scripts and new currencies, and the paid app got new questions.
- **The judge is a program** where that is possible. It reads the answer, not our opinion of it.

## What didn't work

| What | What came out | What we did |
|---|---|---|
| `check-before-send` with Codex | Found twice as much, but took 44.5 seconds instead of 36 | Made its script shorter. We claim no gain for Codex |
| Merit on a good day, first round | 7 of 12 with and without it | Merit now looks for a rate with today's date. New scripts: 12 of 12 against 8 |
| The app on paid services | 2 of 5 with new questions | Wrote the app anew. Then 8 of 10 |
| Our first workflow, [`ready-to-submit`](../workflows/ready-to-submit.md) | 34.5 seconds instead of 32 | Dropped as a product. [Its runs](../workflows/lift) are still here |
| Filling in facts for an agent | A plain agent was better and faster | Stopped. Merit holds messages instead |
| The first two real sends | One refused, one without a clear answer | Merit said so each time. The third arrived |

The [proof page](https://merit-theta-six.vercel.app/proof) has all of it, with every miss.

## What these numbers don't show

- How often a rate service breaks, or how often agents make such mistakes.
- Anything about services other than exchange rates, for the 24 scripts.
- A large sample. Rounds have 4 to 24 cases, and we wrote the drafts and questions ourselves.
- That a mistake of another kind is found. The workflow was tested with the kinds that it was made for.
- A replay from Produck, for the rounds of `check-before-send`. There the agents got its text. Saved in Produck, it ran in three sessions of its own, and is listed as verified.

## Check more of it

| Command | What it does | Needs |
|---|---|---|
| `node scripts/evidence.mjs` | The README's numbers, from the raw runs | nothing |
| `pnpm install && pnpm test` | 515 tests against a stand-in for Produck | nothing |
| `node workflows/check/run.mjs check` | Shows how the grader judges four answers | nothing |
| `node merit.mjs rehearse --check -- node ticket.mjs` | The email an app would send when the rate is wrong. [`merit.mjs`](../public/merit.mjs), [`ticket.mjs`](../public/kit/ticket.mjs) | a free Produck key |
| `node merit.mjs agent` | Your own agent, with its sends held | a free Produck key |
