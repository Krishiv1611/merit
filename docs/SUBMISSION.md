# Merit: which API can your agent trust?

**The problem.** An agent that needs a fact can reach dozens of services. Some don't know, some are down, and some are confidently wrong. Choosing one is guesswork, and one wrong answer looks just like a right one.

**Who has it.** Anyone building an agent, and anyone with a half-filled list.

**What Merit does.** You show it three answers you know. It finds services on Produck, tests them on your answers, and gives you the one that gets them right, as a call for `execute` or a file for any project. Then it fills in the rest of your list. A second source has to give the same answer before Merit says "Two sources"; otherwise it says "One source", "In doubt" or "Not found".

**How it uses Produck.** `search` finds services and reads what each route needs. `execute` makes every call and reads whole web pages inside it. No service is named in the code. Different questions have different winners: a company's base, a city's time zone, a currency code's name.

**Reliability.** Shared waits when a service is rate limited, a day's cache, backups, partial results before a time limit, and no paid calls on our account. A test breaks 192 replies in eight ways, and no wrong answer ends up with two sources.

**Proof.** A blind list, saved before its first run, with every miss published at /proof.

**Reuse.** Two workflows for coding agents: replace a broken or paid lookup, and check that a repository is ready to submit.
