# Merit: would you send this email?

**Your agent looks up a price and emails it, in one tool call. Merit stops just the email, and asks you first.**

**The problem.** Produck gives an agent one tool for everything, `execute`. When Claude Code or Codex asks "may I run execute?", nobody can see whether that is a currency lookup or an email to a customer. So people press "always allow". Then one day a customer reads "your ticket costs ₹45.84" instead of ₹4,584.44.

**What Merit does.** One file stands between your agent and Produck, on your computer. Lookups go through. Whatever would send, pay, change or delete something waits for your yes, shown as the message it is. Every number in it says where it comes from: which service said it and when, which sum it is, or that only your agent wrote it. After a yes, exactly that message is sent, in one attempt. Your agent never needs your key.

**And when the service lies?** Every exchange rate gets a second opinion from another service on Produck, and tested stand-ins take over when one is down. `rehearse` runs your own app with nothing delivered, so that you can read what it would have sent on a bad day.

**See it.** https://merit-theta-six.vercel.app shows you an email from an agent. Press the price before you decide. Below it is what a real Codex did, a rate that you can make lie, and a duck with a plug under every service. Then turn off your own Wi-Fi.

**How it uses Produck.** `search` finds who could do a job, and an audition tries each on known answers. `execute` makes every call, and Merit wraps an app's code inside it, so it can hold back a single call, and let a stand-in answer in the same run and in the same shape. Used together: Open-Meteo Geocoding, Wikipedia, Frankfurter, CoinGecko, Exa, Tavily, Firecrawl, ElevenLabs, Deepgram, and Resend, which waits for a yes.

**Reliability.** Eight ways of failing, each tested: down, too many requests, a failure inside a 200, half a reply, a missing answer, silence, Produck's own tool failing, and a wrong rate. If two services disagree and neither is impossible, your app gets an error, not a guess. A call that sends is never sent twice.

**Reuse.** One line for your agent: *Read https://merit-theta-six.vercel.app/ask-first.md and follow it.* For an app: *Read https://merit-theta-six.vercel.app/add-a-backup.md and follow it for this project.* That one works in an empty folder too. Of six programs that agents wrote with an earlier version, six survived every case; without it, one of six.

**Proof.** Every run and every miss, including a hole in our own test and two ideas that didn't work: https://merit-theta-six.vercel.app/proof
