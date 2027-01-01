# Does an app on paid services go on?

[`ask.mjs`](../../public/kit/ask.mjs) finds pages with Exa and reads them with Firecrawl. `merit.mjs try --paid` takes each away in turn, live. An answer is right when it contains the expected name.

## What happened before

- 31 December, twice, "Which river flows through Budapest?": 1 of 2 failures went on, each time. We changed the app once and Merit once.
- 1 January, the same question with both changes: 2 of 2. Then two questions that we had chosen before that run: the capital of Australia 2 of 2, the highest mountain in Africa **1 of 2**. Tavily had found a page with exam questions, and our app gave the page's own question as the answer. We fixed the app: a sentence that ends with a question mark is no answer.

## The last round, written and committed before its run

1. Three new questions, in [run.mjs](run.mjs), each with one right name. And the one about Africa again, which doesn't count as new.
2. Each runs once. Nothing is repeated, and nothing is changed in between.
3. All of them are published, here and on the proof page.

**What came out** ([results.json](results.json)): the Mona Lisa 2 of 2, the deepest ocean 2 of 2, the largest planet **1 of 2**, Africa again 2 of 2. Merit's stand-ins answered every time. With Exa down, our app quoted "It is the 5th largest planet in the solar system", from a passage about Earth. We fixed the app: a sentence that begins with "It" says nothing once it stands alone.

## One more, written and committed before its run, and then no more

Three new questions, in [run.mjs](run.mjs), by the same rules. Whatever comes out is the last word: results-2.json.
