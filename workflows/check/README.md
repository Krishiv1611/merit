# Does `check-before-send` help an agent that has Produck anyway?

Written and committed on 1 January 2027, before the first run.

## The rules

1. Ten short drafts ([drafts.json](drafts.json)). Five have one or two mistakes, six in all: two versions with a critical hole, two converted prices, an archived project, one that isn't there. Five have none. We looked every answer up at OSV, GitHub, Frankfurter and CoinGecko before we wrote the drafts.
2. Each draft is checked by two fresh Codex sessions (gpt-6.3-astra, its usual effort): one cold, one that also gets the text of [check-before-send.md](../../public/check-before-send.md). Everything else is the same: the model, the request, and the same access to Produck. Whatever would send or change something is blocked on this computer, for both.
3. The request, word for word, is in [run.mjs](run.mjs). It tells both that they may only use free services, and both have to end with the same line of JSON.
4. Counted by a program, from that line: how many of the six mistakes were found, and false alarms, which is every other thing that it calls wrong. Also seconds, calls to Produck, and tokens.
5. No session is repeated, except one that the service refused to answer at all.
6. **We say that it helps only if** it finds at least as many mistakes with no more false alarms, and needs both fewer calls and less time (the middle of ten). Otherwise we publish that it doesn't.

## Round 1, and why there is a round 2

With the workflow: 6 of 6 mistakes. Cold: 3 of 6. No false alarms. Fewer calls (4 against 5), but not less time (44.5 seconds against 36). By rule 6 that isn't enough, so we don't say that round 1 shows a lift. Cold, the agent read an OSV advisory about the very version in the draft, and reported no error.

The workflow was slower because the agent writes out its script each time, and the script had 3,500 characters. We made it half as long and wrote down that its four services are public, so that nobody has to look that up.

**Round 2, written before its first run:** ten new drafts ([drafts-2.json](drafts-2.json)) with other packages, projects and amounts, looked up beforehand in the same way. The same model, request and grader, and all six rules. Both rounds are published, whatever comes out.

## Round 2 is unfinished, and round 3, written before its first run

Codex reached its usage limit in the seventh draft of round 2. The sessions that were cut off aren't counted, and the four missing drafts are run when the limit is over. Until then round 2 stands here as it is: unfinished, and no claim rests on it.

**Round 3:** the ten drafts of round 2, all of them, with another model: Gemini Helium (gemini-helium-high) in Antigravity. Same request, same grader, same six rules. In between, a review found faults in the workflow's script, such as taking a failed look-up of the better version for "no holes there". Round 3 runs with the repaired one.

## What it doesn't show

One model, ten small drafts that we wrote ourselves, one run each. The mistakes are of the kind that the workflow was written for. And this is "with the workflow's text", not a replay of a workflow saved in Produck.

`node --env-file=.env.local workflows/check/run.mjs`, with a 2 at the end for round 2, and with a 3 for round 3.
