# Merit

**Show it three rows you know. It finds the services that get them right, fills in the rest, and flags anything a second source won't back.**

Built for the Produck Quackathon, 30 December 2026 to 1 January 2027. Theme: give your agents the best services for any task.

You have a list of companies and need each one's website, headquarters and country. You already know a few. Merit uses those as an exam: services found through [Produck](https://agentic.tryproduck.com/quickstart) must get your rows right before they may fill in anything else.

## See it in a minute

1. Open the app. The list you see was filled in by live services, and says when.
2. Type a company in **Add a company**. Its row fills in while you watch.
3. Click an amber cell. You see the exact words it came from, and who doubts it.
4. Click a column's name. You see the exam: who passed, who is out, and what they got wrong.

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

**The second source.** Each filled value is compared with the backup's answer, or looked for word for word in what somebody else says about the same thing. If a column is fed by another column, the first source's own words are checked too.

**No service is named in the code.** You can check: search `lib`, `server`, `components` and `app` for any of them. What to send is worked out from each route's own description. The search phrases are the column's name, such as "Official website of a Company", plus two general ones: "search the web", and "look up an encyclopedia article summary" for second sources.

**AI never fills a cell and never picks a service.** It has one optional job: suggesting your first few answers, which don't count until you keep them. Values are copied from a source you can read. That source may itself have been written with AI.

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
| Service down, slow or rate limited | One slower retry, then the backup |
| "Out of credits" while credits remain, seen when calls run together | Shared-account calls run two at a time, with a retry |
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
claude mcp add --transport http merit https://YOUR-MERIT-ADDRESS/mcp
```

The agent sends rows it knows and gets the rest back with sources and a status. In our test, Claude passed on that Kochi was unconfirmed and told the user to check it.

**Use in Claude** in the app also turns your finished list into a skill with the services that passed.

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
- Up to 4 columns and 20 rows. Few columns end up with a backup, because few services can answer the same question without an account.
- The public site has a daily limit for each visitor and a total for everyone. Your own free Produck key removes both.

## Others in this space

Clay fills columns from data providers, and spreadsheets now have AI fill. Both are quicker to start. In this hackathon, [Still Stands](https://github.com/vignesh69420/still-stands) checks claims against live services and [Still True](https://github.com/sanjib292/still-true) checks what an agent says against docs. Merit's part is the exam on your own rows.
