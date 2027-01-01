# Does `check-before-send` help an agent that has Produck anyway?

Written and committed on 1 January 2027, before the first run.

## The rules

1. Ten short drafts ([drafts.json](drafts.json)). Five have one or two mistakes, six in all: two versions with a critical hole, two converted prices, an archived project, one that isn't there. Five have none. We looked every answer up at OSV, GitHub, Frankfurter and CoinGecko before we wrote the drafts.
2. Each draft is checked by two fresh Codex sessions (gpt-6.3-astra, its usual effort): one cold, one that also gets the text of [check-before-send.md](../../public/check-before-send.md). Everything else is the same: the model, the request, and the same access to Produck. Whatever would send or change something is blocked on this computer, for both.
3. The request, word for word, is in [run.mjs](run.mjs). It tells both that they may only use free services, and both have to end with the same line of JSON.
4. Counted by a program, from that line: how many of the six mistakes were found, and false alarms, which is every other thing that it calls wrong. Also seconds, calls to Produck, and tokens.
5. No session is repeated, except one that the service refused to answer at all.
6. **We say that it helps only if** it finds at least as many mistakes with no more false alarms, and needs both fewer calls and less time (the middle of ten). Otherwise we publish that it doesn't.

## What it doesn't show

One model, ten small drafts that we wrote ourselves, one run each. The mistakes are of the kind that the workflow was written for. And this is "with the workflow's text", not a replay of a workflow saved in Produck.

`node --env-file=.env.local workflows/check/run.mjs`
