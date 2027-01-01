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

## What came out

| | Drafts | Mistakes found | False alarms | Calls | Seconds | Tokens |
|---|---|---|---|---|---|---|
| Round 1, Codex, cold | 10 | 3 of 6 | 0 | 5 | 36 | 116,545 |
| Round 1, Codex, with | 10 | 6 of 6 | 0 | 4 | 44.5 | 112,893 |
| Round 2, Codex, cold, unfinished | 6 | 3 of 6 | 0 | 7.5 | 45 | 177,691 |
| Round 2, Codex, with, unfinished | 6 | 6 of 6 | 0 | 4.5 | 43.5 | 119,573 |
| Round 3, Gemini, cold | 10 | 5 of 6 | 0 | 8.5 | 106 | 65,324 |
| Round 3, Gemini, with | 10 | 6 of 6 | 0 | 5 | 67 | 30,777 |
| Round 4, Gemini, cold | 10 | 5 of 6 | 0 | 8.5 | 97 | 63,297 |
| Round 4, Gemini, with | 10 | 6 of 6 | 0 | 5 | 71 | 36,995 |

Calls, seconds and tokens are the middle of the sessions. By rule 6, round 3 shows a lift: for Gemini Helium, on these ten drafts. Round 1 shows none, and round 2 is unfinished.

After round 3 another review found two more faults in the script: it could name a fix that is a test release or older than the version in the draft, and it overlooked ratings that OSV writes as "medium" or in small letters. Both are repaired. Rounds 1 to 3 ran before that.

## Round 4, written before its first run

The script was repaired after round 3, and nobody had measured the repaired one. So: round 3 once more, with the same model, the same ten drafts and the same six rules, and the script as it is now. It can show that the repair broke nothing. It isn't new evidence, because the drafts are the same. Each session runs once, and it is published whatever comes out: results-4.json.

**What came out:** the same as in round 3, so the repair broke nothing. Produck was down during drafts 15 and 16 and answered "Gateway Timeout" to all four sessions, with and without the workflow. By rule 5 those four ran once more; the ones that got no answer are kept in the file under `notCounted`. With them instead, it would be 4 of 6 against 3 of 6. Our grader couldn't read the last line of one session without the workflow, for draft 16. It names nothing as wrong, and that draft has no mistake, so nothing changes.

## What it doesn't show

Two models, twenty small drafts that we wrote ourselves, one run each. The mistakes are of the kind that the workflow was written for. And this is "with the workflow's text", not a replay of a workflow saved in Produck.

`node --env-file=.env.local workflows/check/run.mjs`, with a 2 at the end for round 2, with a 3 for round 3, and with a 4 for round 4.
