# Merit: pull any plug, the show goes on

**The problem.** Apps built on other people's services stop when one of them stops. While we built this, the router was briefly down several times, services were busy, and credits ran out. Someone who opens your link at that moment sees a broken app.

**What Merit does.** It gives every service your app depends on an understudy, tested before it is needed. If the main service fails in any way, the understudy answers in the same shape. If nobody can be reached, you get the last good reply, with its date. Otherwise an honest error, never a guess.

**See it.** https://merit-theta-six.vercel.app shows a duck, its price where you are, and a plug under every service. Pull any of them.

**How it uses Produck.** `search` finds who could do a job, and an audition tries each one on known answers. `execute` makes every call. The stage chains city lookup, exchange rates and speech, each with a stand-in: Open-Meteo Geocoding and Wikipedia, Frankfurter and CoinGecko, ElevenLabs and Deepgram.

**Reliability.** A failure hidden inside a 200, a reply cut off, a timeout, "wait 3 seconds", a value that can't be right, and Produck itself being down are each handled and tested. `break.mjs` causes them on purpose, in any project.

**Reuse.** One line for your agent: *Read https://merit-theta-six.vercel.app/add-a-backup.md and follow it for the Produck calls in this project.* Two small files, nothing to install, one changed call.

**Proof.** In twelve runs, agents with our workflow wrote a backup in 3.5 turns and 30 seconds (middle run) instead of 8.5 turns and 93.5 seconds, and their programs survived 54 of 54 failures instead of 49. Every run and every miss, including two ideas of ours that didn't work, is at https://merit-theta-six.vercel.app/proof.

---

**For the event chat** (send it yourself, if you like it):

> Judges may open your link after your credits run out, or while a service is down. This gives a Produck call in your app a tested backup and a dated last good reply: tell Claude Code "Read https://merit-theta-six.vercel.app/add-a-backup.md and follow it for the Produck calls in this project." Two small files, nothing to install. If it breaks something for you, tell me and I'll fix it.
