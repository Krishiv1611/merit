# Merit: would you send this email?

**The problem.** "Your ticket costs ₹45.84." The app was fine and the service said 200 OK, but its exchange rate was wrong by a hundred times. Tests don't show you that email. Your customer does.

**What Merit does.** One command runs your own app with nothing delivered. A page opens with a switch for each service it uses: Works, Down, Lies. Use your app, and read the exact email it would have sent, next to the right one. Then switch Merit on: another service on Produck, tested beforehand, gives a second opinion on every rate and stands in for what is down. Nothing in your project changes, and your key goes to Produck only, never to us.

**See it.** https://merit-theta-six.vercel.app asks you the question with your own name. Below it is a duck, its price in any city, and a plug under every service. Pull any of them. Then turn off your own Wi-Fi.

**How it uses Produck.** `search` finds who could do a job, and an audition tries each on known answers. `execute` makes every call, and Merit wraps an app's code inside it, so it can hold back what would be sent, and let a stand-in answer in the same run and in the same shape. Used together: Open-Meteo Geocoding, Wikipedia, Frankfurter, CoinGecko, Exa, Tavily, Firecrawl, ElevenLabs, Deepgram, and Resend, which is held back in every rehearsal.

**Reliability.** Eight ways of failing, each tested: down, too many requests, a failure inside a 200, half a reply, a missing answer, silence, Produck's own tool failing, and a wrong rate. If two services disagree and neither is impossible, your app gets an error, not a guess. A call that sends is never sent twice.

**Reuse.** One line for your agent: *Read https://merit-theta-six.vercel.app/add-a-backup.md and follow it for this project.* It works in an empty folder too. Of six programs that agents wrote with an earlier version, six survived every case; without it, one of six.

**Proof.** Every run and every miss, including a hole in our own test and two ideas that didn't work: https://merit-theta-six.vercel.app/proof
