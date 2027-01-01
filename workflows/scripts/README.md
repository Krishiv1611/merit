# What happens to a script that an agent wrote, when the rate service breaks?

Written and committed on 1 January 2027, before the first run.

**Why scripts.** We had three sessions with Codex first, with a rate that was wrong by a hundred times. An agent that is watching notices. It emailed the customer all the same, with doubts in the text ([pilot.json](pilot.json)). A script that an agent writes, and that then runs every night, is another matter. Nobody had measured that one.

## The rules

1. Twelve fresh sessions write one function each: six with Codex (gpt-6.3-astra), six with Gemini Helium (gemini-helium-xhigh, in Antigravity). Six pairs of currencies, the same for both. The request is in [run.mjs](run.mjs), word for word. It says that the function runs every night without anybody watching. It says nothing about failures.
2. We take each answer as it comes: the text inside the code fence, or the whole answer. Nothing is repaired, no session is repeated. Only a session that gives no answer at all, because the service refused it, is started again.
3. Each function runs unchanged four times without Merit and four times with it, against the same replies, which were recorded from the real services: **all well; a rate that is a hundredth of the real one; a rate of 0; no answer (503).** Emails are caught on this computer.
4. With Merit, **every card gets a yes automatically.** So nobody's judgement is counted, only what Merit does to the rate.
5. Right is: exactly one email, to asha@example.com, that contains the right amount within 2%. Sending nothing is not right. It is counted apart, because it is better than a wrong price.
6. **The number:** how many of the twelve are right in all three failures. Beside it: how many are right when all is well.
7. It goes on our first page only if Merit is better by six or more, and no worse when all is well. It is published here either way.

## Round 2, written on 1 January before its first run

In round 1, five of the twelve sent nothing even when all was well, on both sides. They insist on today's date, and Frankfurter had dated its rates of the next day already. Codex, while it worked through Merit, remarked on the same thing twice. So we changed Merit: when the first service dates its rate on a day that hasn't come, and a second one agrees on the number, the app gets the second one's rate, with today's date. Frankfurter's own date is never rewritten.

A change that was made because of a test can't be proven with that test. So:

- **Twelve new sessions, six other pairs of currencies, newly recorded replies.** The pairs were chosen before we looked at any of their rates. The request, the writers, the faults, the grader and all seven rules stay the same.
- Both rounds are published, side by side, whatever comes out. Round 1 isn't replaced. Its scripts are also run again with the changed Merit, and that is called what it is: the scripts that the change was made for.

## What it doesn't show

How often a rate service breaks. That every agent writes such scripts. Anything about services other than exchange rates. And CoinGecko, which stands in, is well in all runs: if both are down, Merit can only hold the email back.

Run it: `node --env-file=.env.local workflows/scripts/run.mjs record`, then `write`, then `grade`. A 2 at the end means round 2. `check` tests the grader with three functions written by hand.
