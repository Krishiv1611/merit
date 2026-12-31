# Merit: see your own app lose a service, and then keep going

**The problem.** An app built on other people's services stops when one of them stops. Someone who opens your link at that moment sees a broken app.

**What Merit does.** One command runs your own app with each service it reads from down, as it is and with an understudy: another service on Produck that gave the same answers when we tested both. Nothing in your project changes and your key goes to Produck only, never to us. The same file can stay on and keep the app going.

**See it.** https://merit-theta-six.vercel.app has a duck, its price in any city, and a plug under every service. Pull any of them. Then turn off your own Wi-Fi.

**How it uses Produck.** `search` finds who could do a job, and an audition tries each on known answers. `execute` makes every call, and Merit wraps an app's code inside it, so the stand-in answers in the same run and in the same shape. Used together: Open-Meteo Geocoding, Wikipedia, Frankfurter, CoinGecko, Exa, Tavily, Firecrawl, ElevenLabs and Deepgram.

**Reliability.** Seven ways of failing, each tested: down, too many requests, a failure inside a 200, half a reply, a missing answer, silence, and Produck's own tool failing. A call that could send or pay never gets out during a test and is never sent twice.

**Reuse.** One line for your agent: *Read https://merit-theta-six.vercel.app/add-a-backup.md and follow it for this project.* It works in an empty folder too. Of six programs that agents wrote with an earlier version, six survived every case; without it, one of six.

**Proof.** Every run and every miss, including two ideas of ours that didn't work: https://merit-theta-six.vercel.app/proof
