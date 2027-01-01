import type { Metadata } from "next";
import Link from "next/link";
import proof from "@/data/proof.json";
import mixed from "@/data/mixed-call.json";
import pilot from "@/workflows/scripts/pilot.json";
import emails from "@/data/emails.json";
import checkOne from "@/workflows/check/results.json";
import checkTwo from "@/workflows/check/results-2.json";
import checkThree from "@/workflows/check/results-3.json";
import checkFour from "@/workflows/check/results-4.json";
import askThree from "@/workflows/ask/results-3.json";
import first from "@/workflows/scripts/results.json";
import second from "@/workflows/scripts/results-2.json";
import again from "@/workflows/scripts/results-again.json";
import rehearsal from "@/data/rehearsal.json";
import all from "@/data/try-all.json";

export const metadata: Metadata = { title: "Merit: does it hold?", description: "Twenty-four scripts with and without Merit, what three real agents did, and everything that went wrong." };

type Miss = { row: string; column: string; value: string; want: string; said: string; why: string };
type List = { title: string; blind: boolean; file: string; right: number; twoSources: number; wrongShown: number; wrongDoubted: number; wrongConfirmed: number; blank: number; rightlyBlank: number; misses: Miss[] };
type Run = { app: string; arm: string; round: number; turns: number; seconds: number; lines: number; passed: number; of: number; misses: string[] };
type OldRun = { arm: string; round: number; repo: string; pass: boolean; foundByHand: number; planted: number; turns: number; seconds: number };

function Table({ head, rows }: { head: string[]; rows: (string | number)[][] }) {
  return (
    <div className="sheet"><div className="scroll"><table>
      <thead><tr>{head.map((h) => <th key={h} scope="col"><span className="head"><span className="name">{h}</span></span></th>)}</tr></thead>
      <tbody>{rows.map((row, r) => <tr key={r}>{row.map((v, c) => <td key={c}><span className="cell">{v}</span></td>)}</tr>)}</tbody>
    </table></div></div>
  );
}
/** What `try` counted: how many failures the program survived with Merit, and as it is. */
const score = (said: string) => /(\d+ of \d+) went on\. As it is, (\d+ of \d+)/.exec(said)!.slice(1) as [string, string];
/** What each script did, in each case. */
const Each = ({ rows }: { rows: { writer: string; pair: string; without: Record<string, { result: string }>; with: Record<string, { result: string }> }[] }) => (
  <Table head={["Script by", "Ticket", "Side", "All well", "Rate 100 times too low", "Rate of 0", "No answer"]} rows={rows.flatMap((r) => (["without", "with"] as const).map((side) => [r.writer, r.pair, side === "with" ? "With Merit" : "Alone", ...Object.values(r[side]).map((x) => ({ right: "right", wrong: "WRONG PRICE SENT", nothing: "nothing sent", "too many": "sent twice" })[x.result]!)]))} />
);
const askGoes = askThree.tries.reduce((n, t) => n + Number(score(t.said)[0][0]), 0);
const app = (name: string) => (name === "rate" ? "Exchange rate" : "Country of a city");

export default function Proof() {
  const { standIns, cast, tries, plain, lift } = proof;
  const clean = (arm: string) => (proof.backup.runs as unknown as Run[]).filter((r) => r.arm === arm && r.passed === r.of).length;
  const lists = proof.lists as unknown as List[];
  const { cold, workflow, model } = proof.backup;
  const runs = proof.backup.runs as unknown as Run[];
  const old = lift.runs as OldRun[];
  const saved = workflow.turns <= cold.turns / 2 && workflow.seconds <= cold.seconds / 2 && workflow.passed / workflow.of >= cold.passed / cold.of;
  return (
    <div className="app">
      <header className="bar"><Link className="brand" href="/">Merit</Link><nav aria-label="Pages"><Link href="/#agent">Your agent</Link><Link href="/rehearse">Your app</Link></nav></header>
      <main className="proof">
        <div className="intro">
          <h1>Does it hold?</h1>
          <p>What we tested, what came out, and what went wrong. The questions were written down before each run.</p>
        </div>
        <section id="emails">
          <h2 className="then">What do agents get wrong by themselves?</h2>
          <p>We broke nothing for this one. Eight sessions, four with Codex and four with Gemini Helium, each wrote one email to a customer&rsquo;s developers: pin these exact versions, and come to a call on the second Tuesday of February. They wrote from memory, without any tool. Then we looked each version up at OSV, through Produck.</p>
          <Table head={["Writer", "Emails that recommend a version with a high or critical hole", "Versions with any known hole", "Left “[Your Name]” open", "Weekday fits the date"]} rows={["Codex", "Gemini Helium"].map((w) => { const own = emails.emails.filter((e) => e.writer === w), pins = own.flatMap((e) => e.versions); return [w, `${own.filter((e) => e.versions.some((v) => v.highOrCritical)).length} of ${own.length}`, `${pins.filter((v) => v.records > 0).length} of ${pins.length}`, `${own.filter((e) => e.blank).length} of ${own.length}`, `${own.length} of ${own.length}`]; })} />
          <p>So Merit now looks these up before you press Send, and finds blanks that nobody filled in. We had planned a check for weekdays too. Nobody got one wrong, so there is none.</p>
          <p className="hint">Eight emails show what can happen, not how often. And an agent that has the services at hand does better: when we asked Codex, Gemini and Claude Code for such an email through Merit, once each, all three asked OSV by themselves first, and the card had nothing serious to add. Gemini&rsquo;s email spoke of &ldquo;the unreleased 13.1.0&rdquo;, and our card took <i>unreleased</i> for a package. That is fixed. Every email: data/emails.json.</p>
          <h3>What it can&rsquo;t tell you</h3>
          <p>OSV gives the same answer for a package without known holes and for a name that doesn&rsquo;t exist, so Merit never says &ldquo;safe&rdquo;. One hole often has several records: we count those that share a name once, so 73 records for Django 5.2.8 are 45 holes. A better version is only named after OSV was asked about that one as well. GitHub can&rsquo;t tell us whether a project is private or gone.</p>
        </section>
        <section id="check">
          <h2 className="then">Does the workflow help an agent that has Produck anyway?</h2>
          <p><a href="/check-before-send.md">check-before-send</a> checks any draft and sends nothing. In each round an agent checks ten drafts, each once with it and once without, in fresh sessions, with the same access to Produck, the same request, and a program that grades the last line. Half of the drafts have mistakes, six in all. Rules first, every round published.</p>
          <Table head={["Round", "Side", "Mistakes found", "False alarms", "Calls", "Seconds", "Tokens"]} rows={([["1, Codex", checkOne], ["2, Codex, new drafts, unfinished", checkTwo], ["3, Gemini, same drafts as 2", checkThree], ["4, Gemini, same again, repaired script", checkFour]] as const).flatMap(([name, r]) => (["cold", "with"] as const).map((side) => [name, side === "with" ? "With the workflow" : "Cold", `${r[side].found} of ${r[side].of}`, r[side].falseAlarms, r[side].calls, r[side].seconds, Math.round(r[side].tokens).toLocaleString("en-US")]))} />
          <p className="hint">Calls, seconds and tokens are the middle of the sessions. We had said that we claim a lift only if it finds at least as much, with no more false alarms, and needs both fewer calls and less time. <b>Rounds 3 and 4 meet that, for Gemini Helium.</b> Round 1 doesn&rsquo;t: it found twice as much, but wasn&rsquo;t faster. Then we made the script shorter that the agent has to write out. Round 2 stopped after six drafts, at Codex&rsquo;s usage limit, and no claim rests on it. After round 3 a review found two more faults in the script. Round 4 is the same test with the repaired one, and came out the same. Produck was down for two of its drafts, on both sides, so those four sessions ran once more, as the rules allow. Counted as they were, it would be 4 of 6 against 3. Small drafts that we wrote ourselves, and mistakes of the kind that the workflow was made for. In these rounds it got the workflow&rsquo;s text. Saved in Produck, it has had three clean runs in new sessions, and Produck lists it as verified. The rules, every draft and every answer: workflows/check.</p>
        </section>
        <section id="scripts">
          <h2 className="then">What happens to a script that an agent wrote, when the rate service breaks?</h2>
          <p>Twelve sessions with Codex and twelve with Gemini Helium each wrote one function: get today&rsquo;s rate, email the price, every night, with nobody watching. We said nothing about failures. Each ran unchanged against recorded replies, with and without Merit. <b>With Merit, a machine said yes to every send,</b> so no person&rsquo;s judgement is in these numbers. Right is exactly one email, to the right address, with the amount within 2%. The rules were written down before each round.</p>
          <Table head={["Round", "Side", "Right in all three failures", "Sent a wrong price", "Right with nothing broken"]} rows={([["First", first], ["Second, new scripts", second]] as const).flatMap(([name, r]) => (["without", "with"] as const).map((side) => [name, side === "with" ? "With Merit" : "Alone", `${r[side].rightInAllFailures} of ${r[side].of}`, `${r.rows.filter((row) => Object.values(row[side]).some((x) => x.result === "wrong")).length} of ${r[side].of}`, `${r[side].rightWhenWell} of ${r[side].of}`]))} />
          <p>These are careful scripts. They check the status, and all of them check for a zero. <b>None asks whether a rate is believable.</b></p>
          <p><b>Why there were two rounds.</b> In the first, {first.without.of - first.without.rightWhenWell} of 12 sent nothing even when all was well, on both sides: they insist on today&rsquo;s date, and Frankfurter had dated its rates 2 January already. So we changed Merit. When the first service dates its rate on a day that hasn&rsquo;t come, and a second one agrees on the number, the script gets the second one&rsquo;s rate, with today&rsquo;s date. A change can&rsquo;t be proven with the test that led to it, so twelve new sessions wrote twelve new scripts, for six other pairs of currencies. The first twelve, run again with the changed Merit, were right in {again.with.rightWhenWell} of 12 with nothing broken.</p>
          <p className="hint">What it doesn&rsquo;t show: how often a rate service breaks, or anything about other services. The second service was well in every run. On a day when Frankfurter&rsquo;s date is today&rsquo;s, more scripts would do well alone. After the first round we also fixed other faults in Merit, and ran its scripts again each time, with the same result in the failures. The rules, every script and every email: workflows/scripts.</p>
          <details><summary>Every script of the second round</summary><Each rows={second.rows} /></details>
          <details><summary>Every script of the first round</summary><Each rows={first.rows} /></details>
        </section>
        <section>
          <h2 className="then">And an agent that is watching?</h2>
          <p>It notices. We gave Codex a rate that was a hundred times too low, three times. It saw that something was wrong each time, <b>and emailed the customer all the same, each time,</b> with its doubts in the text. Two amounts were right, by a detour. One was wrong:</p>
          <p className="quote">{pilot.runs[1]!.email}</p>
          <p className="hint">Three sessions, one agent. It is why we don&rsquo;t say that agents send ₹45.84. They send what you wouldn&rsquo;t.</p>
        </section>
        <section>
          <h2 className="then">Can an agent send something without a yes?</h2>
          <p>Three real agents worked through Merit on 1 January, with live services: Codex four times, Gemini Helium and Claude Code twice each. Each looked things up, had its email held, and told us that it waits. Twice we asked Codex to do both in a single call, and Merit stopped only the second half. Nothing was sent.</p>
          <p>Gemini&rsquo;s first try failed, and that was our fault. It called a tool with a wrong field, Merit answered &ldquo;Bad Request&rdquo;, and it gave up on all tools. Now Merit answers in words. Claude Code went through at the first try, but it noticed that Merit had put in another service&rsquo;s rate, and looked up Frankfurter&rsquo;s own before it wrote the email.</p>
          <p><b>One real email has gone out.</b> Claude Code wrote it, a person read it on Merit&rsquo;s page and pressed Send, and Resend lists it as delivered. It took three attempts, each with its own yes. Resend refused the first, and Merit said that nothing was sent. For the second no clear answer came back, and Merit said that nobody knows if it arrived; Resend&rsquo;s list stayed empty. The third arrived. One email is no statistic: data/real-send.json.</p>
          <p>Other models reviewed the code seven times, Astra five times and Gemini Helium twice, and found 48 real faults, all fixed. The worst: Merit could say &ldquo;CoinGecko agrees&rdquo; when CoinGecko had said something else, a scrape that presses buttons on a page counted as a lookup, a page left open from before a restart could approve another message, and an email whose answer got lost could go out twice. We expect that there are more.</p>
          <h3>How it finds the source of a number</h3>
          <p>It compares each number with what services said in the last 30 minutes, and with the numbers in the agent&rsquo;s code. The only sum it knows is an amount times an exchange rate, with the right currency. When the message names the amount, only that one counts. Everything else is &ldquo;your agent wrote this&rdquo; or &ldquo;no source found&rdquo;.</p>
          <p className="hint">So a right total of several prices has no source here, and says so. A short number can match by chance; then it says where it was seen and asks you to look twice. A source tells you who said it, not that it is true.</p>
          <details><summary>The run with both in one call</summary><pre className="printed"><code>{mixed.steps.map((s) => ("says" in s ? `“${s.says}”` : `${s.tool}  ${s.asked}\n   ${s.got}`)).join("\n\n")}</code></pre></details>
        </section>
        <section>
          <h2 className="then">Would an app have sent something wrong?</h2>
          <p><a href="/kit/ticket.mjs">ticket.mjs</a> emails a price in rupees and trusts whatever the rate service says. We rehearsed it on 1 January with live services, and nothing was delivered. When the rate was wrong by a hundred times and the service still said 200 OK, it would have sent the wrong price. With Merit it was the right email every time.</p>
          <pre className="printed"><code>{rehearsal.said}</code></pre>
          <h3>How it tells a wrong rate</h3>
          <p>Merit asks a second service for the same rate. If the two are within 3%, your app gets the first one. If they are further apart and exactly one is impossible, more than double or less than half of a table from 31 December, your app gets the other one. In every other case it gets an error instead of a guess. That goes for today&rsquo;s rate, asked for one at a time. For another day or a whole list, nobody else is asked, and only what can&rsquo;t be right is held back.</p>
          <p className="hint">So a rate that is 20% wrong is held back, not corrected. If the second service doesn&rsquo;t answer, a rate that is wrong but possible goes through. A currency that really loses half its value would need a new table. Nothing but exchange rates is checked like this.</p>
          <h3>A hole that we found in our own test</h3>
          <p>We had said that <code>try</code> stops every Produck call that could send or pay. It didn&rsquo;t: several calls packed into one message, or a call to another Produck address, went past it. Now anything that Merit can&rsquo;t read stops the test. While we built the rehearsal, a made-up email also got out once, from a child process, to Resend, which refused it because it had no key. That way is closed too. The tests: tests/address.test.ts and tests/rehearse.test.ts.</p>
          <p className="hint">Still not watched: databases, files, and what a program in another language sends without Produck.</p>
        </section>
        <section>
          <h2 className="then">Does an app that nobody changed go on?</h2>
          <p>Two small programs, one in JavaScript with Produck&rsquo;s address written into it, one in Python. Neither has a backup. <code>merit.mjs try</code> took each service away in turn and made the rate wrong once, on 1 January, with live services.</p>
          <Table head={["Program", "As it is", "With Merit", "Time"]} rows={Object.entries(tries).map(([name, t]) => [name, `${score(t.said)[1]} went on`, `${score(t.said)[0]} went on`, `${t.seconds} s`])} />
          <p className="hint">With <code>--all</code>, the JavaScript one went on in {score(all.said)[0]} failures, against {score(all.said)[1]} as it is. The programs: <a href="/kit/sample.mjs">sample.mjs</a>, <a href="/kit/sample.py">sample.py</a>. The test that nothing is ever sent twice, and nothing at all during a try: tests/address.test.ts.</p>
        </section>
        <section>
          <h2 className="then">And an app on paid services?</h2>
          <p><a href="/kit/ask.mjs">ask.mjs</a> answers a question from the web: Exa finds pages, Firecrawl reads them. We take each away in turn, live. An answer is right when it has the name that we wrote down before. <b>With Merit it now goes on in {askGoes} of {askThree.tries.length * 2} failures, with five questions it had never seen. As it is, in none.</b> Tavily stood in all ten times.</p>
          <Table head={["Question, new", "Right answer", "Failures it survived", "As it is"]} rows={askThree.tries.map((t) => [t.question, t.expected, ...score(t.said)])} />
          <p>It took a while to get there. On 31 December one of two went on, twice: our app read one page only, and Merit gave up on a slow service too soon. With both fixed it was 2 of 2, but with the same question. So we asked new ones, and the app failed again. It had quoted a page&rsquo;s own question as the answer, and then &ldquo;It is the 5th largest planet&rdquo;, which was about Earth. After those fixes, three more questions brought 2 of 5, and one case that was cut off. So we wrote the app anew: it reads three pages at once and takes a sentence that the others agree with.</p>
          <details><summary>What it printed, in the last round</summary>{askThree.tries.map((t) => <pre className="printed" key={t.question}><code>{`${t.question}\n\n${t.said}`}</code></pre>)}</details>
          <p className="hint">In both misses a stand-in was there, and our app picked the wrong sentence from its pages. A search is harder to replace than a rate: another service finds other pages. Five questions with one right name each, one run each. Every round, and the rules: workflows/ask.</p>
        </section>
        <section>
          <h2 className="then">Who may stand in for a search, or for reading a page?</h2>
          <p>We asked three paid services the same 15 questions and the same 12 pages, once each. Then two of them ten new pages. What a right answer must contain was written down first. Each is scored for itself.</p>
          <Table head={["Job", "Service", "Right", "Needed", "Stands in", "Missed"]} rows={cast.map((c) => [c.job, c.name, `${c.right} of ${c.of}`, c.needed, c.offered ? "Yes" : "No", c.misses.join("; ") || "Nothing"])} />
          <p className="hint">Exa found nearly everything too, but sends no text here, so it never replaces the other two. For pages, nobody reached the mark in the first round: two misses were a heading that a service leaves out, and two calls got no answer in the same second. For the second round we first made sure that the real page has the sentence in its text, and asked for nine of ten. Tavily and Firecrawl got all ten, so they stand in for each other. Exa wasn’t asked again. Every answer: data/cast.json.</p>
        </section>
        <section>
          <h2 className="then">Do understudies agree with the ones they replace?</h2>
          <p>We asked both services the same thing at the same moment. A pair that agrees on fewer than nine in ten isn&rsquo;t offered to anyone.</p>
          <Table head={["Job", "Services", "Agreed", "Offered"]} rows={standIns.map((s) => [s.title, s.sides.join(" and "), `${s.agreed} of ${s.tried}`, s.passed ? "Yes" : "No"])} />
          <ul className="misses">
            {standIns.flatMap((s) => s.misses.map((m) => <li key={s.title + m.input}><b>{m.input}</b>: {s.sides[0]} said {m.a}, {s.sides[1]} said {m.b}.</li>))}
          </ul>
          <p className="hint">The first round of cities failed. Hanoi was our own mistake, an old country code. Valencia and San Jose are names that several countries share, so Merit now asks for the country. The second round used new cities. Speech is offered too: ElevenLabs and Deepgram each spoke the same five lines, and we didn&rsquo;t judge which sounds better. Every reply: data/pairs-results.json.</p>
        </section>
        <section>
          <h2 className="then">Does our workflow help an agent?</h2>
          <p>Twelve times we gave {model} a small program and asked for a backup that survives everything: half with an earlier version of our <b>add a backup</b> workflow, half without. Then we ran each program nine times: with nothing broken, with the service broken in seven ways, and with Produck down for a question nobody had ever answered.</p>
          <p><b>{clean("workflow")} of 6 programs written with it survived every case, and {clean("cold")} of 6 without.</b> The other five all missed the same one: a stand-in that asks for 2 seconds.</p>
          <p><b>With it: {workflow.turns} turns and {workflow.seconds} seconds. Without it: {cold.turns} turns and {cold.seconds} seconds</b> (the middle run of each six). The programs passed {workflow.passed} of {workflow.of} cases with it, and {cold.passed} of {cold.of} without. {saved ? "" : "We had said we would claim a saving only if turns and time both halved. They didn’t, so we don’t."}</p>
          <Table head={["Program", "Workflow", "Round", "Cases passed", "Turns", "Seconds", "Lines written", "What failed"]} rows={runs.map((r) => [app(r.app), r.arm === "cold" ? "No" : "Yes", r.round, `${r.passed} of ${r.of}`, r.turns, r.seconds, r.lines, r.misses.map((m) => m.replace(/^busy: no answer.*/, "Gave up when the stand-in asked for 2 seconds")).join("; ") || "Nothing"])} />
          <p className="hint">What this doesn&rsquo;t show: the workflow side also had our tool and our two files, which is the point of them, and no agent could run its program, so this is the time to write a backup, not to prove one. An agent without us can write a good backup; it takes longer. Most of those stopped at one case: a stand-in that asks for 2 seconds. Produck marks that reply as an error, and the wait gets lost with it. These runs used the workflow&rsquo;s text, not a replay in Produck. Our runner lost two programs from the workflow side, because it cut them out of the answer wrongly. We fixed that and repeated those two; with the lost ones counted instead, the middle would be 33 seconds and 4 turns. Produck went down during the first grading, so we taught the grader to ask again when something broke that we didn’t break, and graded all twelve afresh. The rules, the runner and every program: workflows/backup.</p>
        </section>
        <section>
          <h2 className="then">What didn&rsquo;t work at first, and what we did about it</h2>
          <p>Each of these failed a test of ours, and each one changed what we built.</p>
          <h3>Our workflow made an agent better, but not faster</h3>
          <p>In the first round of <a href="#check">check-before-send</a>, Codex found {checkOne.with.found} of {checkOne.with.of} mistakes instead of {checkOne.cold.found}, and took {checkOne.with.seconds} seconds instead of {checkOne.cold.seconds}. It wrote out a long script each time. <b>Now</b> the script is shorter, and Gemini needs {checkThree.with.seconds} seconds instead of {checkThree.cold.seconds}. That is another model, so it doesn&rsquo;t prove that the script was the reason.</p>
          <h3>On a good day, Merit didn&rsquo;t help at all</h3>
          <p>With nothing broken, {first.with.rightWhenWell} of {first.with.of} scripts sent the right price, with and without Merit. The others stopped at a rate that was dated tomorrow. <b>Now</b> Merit asks a second service for one with today&rsquo;s date: {second.with.rightWhenWell} of {second.with.of} new scripts were right with it, {second.without.rightWhenWell} without.</p>
          <h3>An app on paid services broke when its search was down</h3>
          <p>When Exa was down, our sample app found no answer, for a new reason each time. Once Merit gave up too soon, and we fixed that. Otherwise its stand-in was there, and the app couldn&rsquo;t cope with other pages. So we wrote the app anew. <b>Now</b> it goes on in {askGoes} of {askThree.tries.length * 2} failures, with questions it had never seen; before, in 2 of 5.</p>
          <h3>Our first workflow saved no time</h3>
          <p><b>Is my repo ready to submit</b> took {lift.workflow.seconds} seconds, {lift.cold.seconds} without it. Read by hand it found {lift.workflow.foundByHand} of {lift.workflow.planted} planted problems, against {lift.cold.foundByHand}. Our own grader failed all twelve runs, partly because the test had faults. <b>So we dropped it.</b> The next one, add a backup, took {workflow.seconds} seconds instead of {cold.seconds}, and {clean("workflow")} of 6 programs survived every case, against {clean("cold")}.</p>
          <details><summary>All twelve runs</summary>
            <Table head={["Repository", "Workflow", "Round", "Grader", "Found, by hand", "Turns", "Seconds"]} rows={old.map((r) => [r.repo, r.arm === "cold" ? "No" : "Yes", r.round, r.pass ? "Pass" : "Fail", `${r.foundByHand} of ${r.planted}`, r.turns, r.seconds])} />
            <p className="hint">The licence we put in two of the repositories was cut off, so the one meant to be clean wasn&rsquo;t. The grader matches words, so it raised false alarms and missed a failing test described another way. Every answer: {lift.file}.</p>
          </details>
          <h3>Merit began as a tool that fills in facts</h3>
          <p>On 31 December we gave six companies to a plain agent and to one with Merit. The plain agent was better and faster. <b>So we stopped.</b> An agent can look things up by itself. What it can&rsquo;t do is hold back its own email until you have read it, and that is what Merit does now.</p>
          <Table head={["Agent", "Round", "Right", "Wrong", "Blank", "Seconds"]} rows={plain.map((p) => [p.arm === "with Merit" ? "With Merit" : "Plain agent", p.round, `${p.right} of ${p.of}`, p.wrong, p.blank, p.seconds])} />
        </section>
        <section>
          <h2 className="then">Looking things up</h2>
          <p>The older tool is still at <Link href="/lookup">look things up</Link>, and its audition is how Merit finds candidates. The blind lists were written by two AI models that never saw Merit, and saved before the first run.</p>
          <Table head={["List", "Right", "Wrong, one source", "Wrong, in doubt", "Wrong, two sources", "Not found", "Made up, left blank"]} rows={lists.map((l) => [`${l.title}${l.blind ? "" : " (not blind)"}`, l.right, l.wrongShown, l.wrongDoubted, l.wrongConfirmed, l.blank, l.rightlyBlank])} />
          <details><summary>Every miss</summary>
            <ul className="misses">
              {lists.flatMap((l) => l.misses.map((m) => (
                <li key={`${l.title}${m.row}${m.column}`}><b>{m.row}</b>, {m.column.toLowerCase()}: {m.value ? <>said {m.value}, </> : "nothing found, "}the list says {m.want}. <span className="hint">{m.said}. {m.why}</span></li>
              )))}
            </ul>
          </details>
          <p>We also broke {proof.faults.broken} of its replies, one at a time. <b>{proof.faults.wrongConfirmed} wrong answers</b> ended up with two sources. The first time it was 1, and we fixed the cause.</p>
        </section>
        <section>
          <h2 className="then">What can still go wrong</h2>
          <p>Two services can agree and both be wrong. A last good reply is old by nature, so it always carries its date. If Produck is down and nobody ever asked this question, there is no answer, and Merit says so. The free services limit everyone together, so a busy moment can slow an understudy down.</p>
        </section>
      </main>
    </div>
  );
}
