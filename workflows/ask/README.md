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

**What came out** ([results-2.json](results-2.json)): the largest desert **1 of 2**, Pride and Prejudice **1 of 2**, the lightest metal **0 of 2**, where the second case was cut off and proves nothing. So: 2 of 5. That is the last word on this way of answering. Merit's stand-ins found and read pages every time, except in the case that was cut off. Our app picked one sentence by counting the question's words, and that depends too much on which page comes first.

## The app, written anew

It now reads three pages at once, and takes the sentence that fits the question and that the other pages agree with. We built it on saved pages for five of the questions above, where it was right in 9 of 10 cases. That proves nothing about new ones.

**Round 3, written and committed before its run:** five questions that we haven't asked yet, in [run.mjs](run.mjs), by the same rules. Each runs once, and all of them are published in results-3.json. A question that Produck itself couldn't serve even with nothing broken is run once more.

**What came out** ([results-3.json](results-3.json)): the river in Cairo 2 of 2, The Starry Night 1 of 2, the largest country in South America 2 of 2, the fastest animal on land 1 of 2, the capital of Canada 2 of 2. **8 of 10 with Merit, 0 of 10 as it is.** Tavily stood in all ten times. In both misses our app picked a sentence without the name.

Five questions with one right name each, one run each: it shows that an app can live with a stand-in for a search, not how often.
