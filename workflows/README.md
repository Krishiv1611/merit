# The measurements

Each folder has its rules or runner, its grader and every result. [What came out of them, in one table](../docs/EVIDENCE.md).

| Folder | The question | Result |
|---|---|---|
| [`scripts`](scripts) | What does a script that an agent wrote send, when the rate service breaks? | 24 of 24 right with Merit, 0 of 24 alone |
| [`check`](check) | Does `check-before-send` help an agent that has Produck anyway? | Finds 6 of 6 each time. Faster with Gemini, not shown for Codex |
| [`ask`](ask) | Does an app on paid services go on when one is down? | 8 of 10 with Merit, none without |
| [`backup`](backup) | Does `add-a-backup` help an agent to write a backup? | 6 of 6 programs survive everything, against 1 of 6 |
| [`lift`](lift) | Did our first workflow, [`ready-to-submit`](ready-to-submit.md), save anything? | No |
| [`replay`](replay) | A test of a replay from Produck with twelve runs | **Never run.** Only its runner and grader are here |
| [`sample`](sample) | A small project for [`replace-a-lookup`](replace-a-lookup.md), a workflow for a single service | |

The three workflows that we recommend are in [`public/`](../public): [`ask-first`](../public/ask-first.md), [`check-before-send`](../public/check-before-send.md) and [`add-a-backup`](../public/add-a-backup.md).
