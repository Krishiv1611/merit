# Merit

**Show it three rows you know. It finds the services that get them right, fills in the rest, and flags anything a second source won't back.**

Built for the Produck Quackathon, 30 December 2026 to 1 January 2027. Theme: give your agents the best services for any task.

You have a list of companies and need each one's website, headquarters and country. You already know a few. Merit uses those as an exam: services found through [Produck](https://agentic.tryproduck.com/quickstart) must get your rows right before they may fill in anything else.

## See it in a minute

1. Open [merit-theta-six.vercel.app](https://merit-theta-six.vercel.app). The list you see was filled in by live services, and says when.
2. Press **Try Cities**. Free services fill the whole list while you watch. One of its cities shares its name with another. See what Merit does with it.
3. Or type a company in **Add a company**.
4. Click an amber cell. You see the exact words it came from, and who doubts it.
5. Look above the table. Each column shows which services tried and how many of your rows they got right. Click one for the details, or to take the winner out and see who else can do it.

## A real example

These happened with live services while recording the opening list. None are staged.

| What happened | What Merit did |
|---|---|
| Asked for the country of "Bangalore", a geocoder said **Pakistan**. There is a Bangalore Town in Sindh | Flagged it: another source had written "Bangalore, Karnataka, India" |
| "San Mateo" came back as the **Philippines** | Asked again as "San Mateo, United States", because the headquarters source had written "San Mateo, California, United States" |
| One service said Safaricom's website is safaricom.et | Out. You said safaricom.co.ke |
| No service gave a headquarters it could stand behind for Nintendo | Left it blank |

## How it works

```
your list ─► search: who could fill this column? ─► the exam, on your rows
                                                        │
        flagged or blank ◄─ second source ◄─ fill ◄─ winner, then backup
```

**The exam.** Two of your rows teach Merit where a service keeps its answer, such as `results.0.country` or the "Headquarters:" line in a page. The rule is then fixed, and your other rows only score it. One wrong answer and the service is out. It may have no answer for one row. Being down is never counted as wrong.

**One short answer.** Some search services can be told what shape their answer should have. Merit notices that from the route's own fields and asks for one short answer. That answer sits the same exam. It is thrown out if none of the pages behind it even names the thing you asked about, because a search can answer with great confidence from pages about something else.

**Two should pass.** Free services go first. Paid ones then try until two have passed, so there is a backup and a second opinion. Cells fill as soon as one has the job.

**The second source.** Each filled value is compared with the backup's answer, or looked for word for word in what somebody else says about the same thing. If a column is fed by another column, the first source's own words are checked too.

**No service is named in the code.** You can check: search `lib`, `server`, `components` and `app` for any of them. What to send is worked out from each route's own description. The search phrases are the column's name, such as "Official website of a Company", plus two general ones: "search the web", and "look up an encyclopedia article summary" for second sources.

**No AI of ours fills a cell or picks a service.** It has one optional job: suggesting your first few answers, which don't count until you keep them. A service may use AI to write its own answer. It still has to pass your exam, name the thing you asked about, and be backed up by someone else to count as confirmed.

## How it uses Produck

| Produck tool | What Merit uses it for |
|---|---|
| `search` | Find services for a column, read what each route needs, and skip those that need an account or do more than look things up |
| `execute` | Every call, during the exam and while filling |

The server signs each request it plans. The browser can only send back signed ones, so the page can't be used to call anything else.

## When things go wrong

| Problem | What happens |
|---|---|
| Produck says 200 but the service inside failed | Read as a failure |
| Free service down, slow or rate limited | One slower retry, then the backup |
| Paid service fails | Never asked twice, because Produck can keep 25 credits on hold for a day after each failure. That service is left out of the rest of the run, and the backup steps in |
| Four paid calls fail within a day | The public site pauses paid calls and says so. Free services carry on |
| Produck refuses paid services with "out of credits", which it also does when credits are only on hold | Up to three slower tries, then it stops waiting and says so. Free services carry on |
| The same paid question again | The earlier reply is reused, with its time shown: a search for a day, a looked-up value such as a price for ten minutes |
| An agent's list takes too long | It gets what is ready after 50 seconds, and a list of what wasn't reached |
| Service needs an account | Passed over, and listed with the reason |
| Reply cut off | Not used |
| Nobody passes | The column stays blank and says why |
| Limit reached, offline, or key refused | It stops, says so, and keeps your list |

## Results

Rows hidden from Merit, asked of live services on 30 December 2026.

| List | Right | Flagged, was right | Flagged, was wrong | Blank | **Wrong and not flagged** |
|---|---|---|---|---|---|
| Companies: website, headquarters, country | 4 | 0 | 0 | 8 | **0** |
| Companies again, with one more known row and one spelling accepted | 3 | 2 | 1 | 2 | **0** |
| Cities: country, time zone | 9 | 1 | 2 | 0 | **0** |

**Read these with care.** The lists were used while Merit was being built, and two rules were added because of mistakes they showed: San Mateo in the Philippines and Kochi in Japan had both been marked as confirmed. They show that the rules work on these rows, not how often Merit is right in general. The first list left 8 of 12 cells blank.

`pnpm exam --live` repeats them with your own key. Every answer is in [`exam`](exam).

## Use it from Claude Code

Merit is also a tool for agents:

```bash
claude mcp add --transport http merit https://merit-theta-six.vercel.app/mcp
```

The agent sends rows it knows and gets the rest back with sources and a status. In our test, Claude passed on that Kochi was unconfirmed and told the user to check it.

**Use in Claude** in the app also turns your finished list into a skill with the services that passed. It runs on your own Produck key, without this site. A test runs its script beside the app and expects the same answers and the same doubts.

## Run it

Needs Node 22 or newer and pnpm.

```bash
pnpm install
cp .env.example .env.local   # add your Produck key
pnpm dev
pnpm test
```

## Limits

- It needs three answers you know, and they can't all be the same.
- It fills short facts: websites, places, numbers. Not descriptions or opinions.
- A name that means two things can still fool it. That is what the amber cells are for.
- Two sources can agree and both be wrong.
- Up to 4 columns and 20 rows. Some columns end up without a backup, because few services can answer the same question without an account.
- The public site has a daily limit for each visitor and a total for everyone. Your own free Produck key removes both.
- On the public site, names you look up through paid services and their replies are kept for a day so they can be reused. Calls on your own key are never kept.

## Others in this space

Clay fills columns from data providers, and spreadsheets now have AI fill. Both are quicker to start. In this hackathon, [Still Stands](https://github.com/vignesh69420/still-stands) checks claims against live services and [Still True](https://github.com/sanjib292/still-true) checks what an agent says against docs. Merit's part is the exam on your own rows.
