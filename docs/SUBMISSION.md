# Merit: would you send this email?

**Your agent looks up a price and emails it, in one tool call. Merit stops just the email, and asks you first.**

**The problem.** Produck gives an agent one tool for everything, `execute`. When Claude Code or Codex asks "may I run execute?", nobody can see whether that is a currency lookup or an email to a customer. So people press "always allow". Then one day a customer reads "your ticket costs ₹45.84" instead of ₹4,584.44.

**What Merit does.** One file stands between your agent and Produck, on your computer. Lookups go through. Whatever would send, pay, change or delete something waits for your yes, shown as the message it is. Every number in it says where it comes from: which service said it and when, which sum it is, or that only your agent wrote it. Package versions and GitHub projects are looked up at OSV and GitHub: "OSV lists 45 known holes in Django 5.2.8, the worst one critical. It lists none in 5.2.20." That is from a real email. We asked Codex for four, from memory, and each recommended a version with a serious hole. After a yes, exactly that message is sent, in one attempt. Your agent never needs your key.

**Does it help?** Codex and Gemini Helium wrote 24 scripts that look up a rate and email a price every night. With a broken exchange-rate service, 24 of 24 emailed the correct price with Merit in all three kinds of failure, against 0 of 24 without, with every send approved automatically. Fifteen of them emailed a price a hundred times too low; with Merit none did. With nothing broken, in the second round, 12 of 12 worked with Merit and 8 of 12 alone, because careful scripts refuse a rate that is dated tomorrow. The rules were committed before each round.

**And an agent that is watching?** It notices. We gave Codex a wrong rate three times. It doubted each time, and emailed the customer anyway, each time.

**See it.** https://merit-theta-six.vercel.app: a duck holds an email from an agent. Press the price before you decide. Below it is a real call from Codex, line by line: what went through, and what was held. `/rehearse` lets you run your own app with nothing delivered, make a rate lie, pull a plug under every service, and turn off your own Wi-Fi.

**How it uses Produck.** `search` finds who could do a job, and an audition tries each on known answers. `execute` makes every call, and Merit wraps an app's code inside it, so it can hold back a single call, and let a stand-in answer in the same run and in the same shape. Used together: Frankfurter, CoinGecko, OSV, GitHub, Open-Meteo Geocoding, Wikipedia, Exa, Tavily, Firecrawl, ElevenLabs, Deepgram, and Resend, which waits for a yes.

**Reliability.** Eight ways of failing, each tested: down, too many requests, a failure inside a 200, half a reply, a missing answer, silence, Produck's own tool failing, and a wrong rate. If two services disagree and neither is impossible, your app gets an error, not a guess. Merit makes one attempt for each yes, and says so when nobody can know if it arrived.

**Reuse.** For any team, with any draft, without Merit: *Read https://merit-theta-six.vercel.app/check-before-send.md and follow it for this draft.* One workflow, six services, nothing sent. Gemini Helium found 6 of 6 planted mistakes with it, 5 of 6 without, in 67 seconds instead of 106. Codex found 6 of 6 against 3 of 6, but wasn’t faster. To hold an agent's sends, one line for your agent: *Read https://merit-theta-six.vercel.app/ask-first.md and follow it.* For an app: *Read https://merit-theta-six.vercel.app/add-a-backup.md and follow it for this project.* That one works in an empty folder too. Of six programs that agents wrote with an earlier version, six survived every case; without it, one of six.

**Proof.** Every run and every miss, including 48 faults that reviews found in Merit, and what we did about what didn’t work: https://merit-theta-six.vercel.app/proof
