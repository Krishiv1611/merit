"use client";
import { useState, type FormEvent } from "react";
import type { Verdict } from "@/lib/grade";
import type { Attempt, Candidate, Outcome } from "@/lib/types";
import { TakeIt } from "./TakeIt";
import { tryingOut, useRun, type Run } from "./useRun";

const SAMPLES = [
  { company: "Notion", website: "notion.com" },
  { company: "Cred", website: "cred.club" },
  { company: "Linear", website: "linear.app" },
];

const VERDICT: Record<Verdict, string> = { right: "Right", wrong: "Wrong", unavailable: "Unavailable", needs_account: "Needs an account" };

const TURNED_AWAY: Partial<Record<Outcome, string>> = {
  not_for_this_job: "Merit has no test for it on this job",
  needs_account: "the routes suggested need an account",
  bench: "not needed this time",
  taken_out: "taken out by you",
};

const seconds = (ms: number) => `${(ms / 1000).toFixed(1)} s`;

export function Merit() {
  const [company, setCompany] = useState("Notion");
  const [website, setWebsite] = useState("notion.com");
  const [asked, setAsked] = useState<{ company: string; website: string } | null>(null);
  const tryout = useRun("/api/tryout");
  const takeout = useRun("/api/takeout");

  const begin = (job: { company: string; website: string }) => {
    setAsked(job);
    takeout.reset();
    void tryout.start(job);
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    begin({ company: company.trim(), website: website.trim() });
  };

  const { result, attempts } = tryout.run;
  const winner = attempts.find((a) => a.service === result?.winner);
  const backup = attempts.find((a) => a.service === result?.backup);
  const running = tryout.run.state === "running";

  return (
    <main>
      <header>
        <p className="brand">Merit</p>
        <h1>Don&rsquo;t guess which service your agent should use. Make them prove it.</h1>
      </header>

      <form onSubmit={submit}>
        <p className="ask">Give one answer you already know.</p>
        <p className="sentence">
          <label htmlFor="company">The website of</label>
          <input id="company" value={company} onChange={(e) => setCompany(e.target.value)} maxLength={80} required autoComplete="off" />
          <label htmlFor="website">is</label>
          <input id="website" value={website} onChange={(e) => setWebsite(e.target.value)} maxLength={120} required autoComplete="off" autoCapitalize="none" spellCheck={false} />
        </p>
        <div className="actions">
          <button className="primary" disabled={running}>{running ? "Testing live…" : "Test the services"}</button>
          <span className="samples">
            Try{" "}
            {SAMPLES.map((s) => (
              <button type="button" key={s.company} disabled={running} onClick={() => { setCompany(s.company); setWebsite(s.website); begin(s); }}>
                {s.company}
              </button>
            ))}
          </span>
        </div>
      </form>

      {tryout.run.state !== "idle" && asked && (
        <section aria-live="polite" aria-label="Try-out results">
          <Board run={tryout.run} winner={result?.winner ?? null} backup={result?.backup ?? null} />
          {result && <Outcome winner={winner} backup={backup} accountProblem={result.accountProblem} ms={result.ms} />}
          {winner && takeout.run.state === "idle" && (
            <div className="takeout">
              <button className="danger" onClick={() => void takeout.start({ ...asked, takenOut: winner.service, backup: backup?.service })}>
                Take out {winner.name}
              </button>
              <p>Switch off the winner and see if the job still gets done.</p>
            </div>
          )}
        </section>
      )}

      {takeout.run.state !== "idle" && winner && asked && (
        <section className="second" aria-live="polite" aria-label="After taking out the winner">
          <h2>You took out {winner.name}. Same job, new search.</h2>
          <Board run={takeout.run} winner={takeout.run.result?.winner ?? null} backup={null} />
          {takeout.run.result && <Recovery run={takeout.run} removed={winner} company={asked.company} />}
        </section>
      )}

      {winner && asked && <TakeIt key={`${asked.company} ${winner.service} ${winner.ms}`} company={asked.company} website={asked.website} winner={winner} backup={backup} />}

      {result && <Receipt tryout={tryout.run} takeout={takeout.run} />}
    </main>
  );
}

function Board({ run, winner, backup }: { run: Run; winner: string | null; backup: string | null }) {
  if (run.state === "error" && !run.search) return <p className="problem" role="alert">{run.error}</p>;
  if (!run.search) return <p className="waiting">Asking Produck which services can do this…</p>;

  const waiting = run.state === "running" ? tryingOut(run.search.candidates).filter((c) => !run.attempts.some((a) => a.service === c.id)) : [];
  const away = run.search.candidates.filter((c) => TURNED_AWAY[c.outcome]);
  return (
    <>
      <ul className="board">
        {run.attempts.map((a) => (
          <li key={a.service} data-verdict={a.verdict}>
            <span className="service">
              {a.name}
              {a.service === winner && <b className="tag">Winner</b>}
              {a.service === backup && <b className="tag quiet">Backup</b>}
            </span>
            <span className="answer">{a.answer ?? "no answer"}</span>
            <span className="verdict">{VERDICT[a.verdict]}{a.verdict === "unavailable" && <small> {a.reason}</small>}</span>
            <span className="time">{seconds(a.ms)}</span>
          </li>
        ))}
        {waiting.map((c) => (
          <li key={c.id} data-verdict="waiting">
            <span className="service">{c.name}</span>
            <span className="answer">trying…</span>
          </li>
        ))}
      </ul>
      {away.length > 0 && <TurnedAway services={away} />}
      {run.state === "error" && <p className="problem" role="alert">{run.error}</p>}
    </>
  );
}

function TurnedAway({ services }: { services: Candidate[] }) {
  return (
    <details className="away">
      <summary>Produck also suggested {services.length} services that did not try out</summary>
      <ul>
        {services.map((c) => (
          <li key={c.id}><b>{c.name}</b> {TURNED_AWAY[c.outcome]}</li>
        ))}
      </ul>
    </details>
  );
}

function Outcome({ winner, backup, accountProblem, ms }: { winner?: Attempt; backup?: Attempt; accountProblem: boolean; ms: number }) {
  if (accountProblem && !winner) return <p className="outcome">Several services said this account is out of credits, so this was not a fair test.</p>;
  if (!winner) return <p className="outcome">No service got it right on your example, so Merit won&rsquo;t pick one.</p>;
  return (
    <p className="outcome">
      <strong>{winner.name}</strong> won on your example{backup ? <>, with <strong>{backup.name}</strong> as a tested backup</> : <>. There is no qualified backup</>}. {seconds(ms)} in total.
    </p>
  );
}

function Recovery({ run, removed, company }: { run: Run; removed: Attempt; company: string }) {
  const saved = run.attempts.find((a) => a.service === run.result?.winner);
  return saved ? (
    <p className="outcome"><strong>{saved.name}</strong> stepped in and found {company} at <strong>{saved.answer}</strong>, {seconds(run.result!.ms)} after you took out {removed.name}.</p>
  ) : (
    <p className="outcome">No other service got it right, so Merit stopped instead of guessing.</p>
  );
}

function Receipt({ tryout, takeout }: { tryout: Run; takeout: Run }) {
  return (
    <details className="receipt">
      <summary>Receipt: every search and call that was made</summary>
      <Calls title="Try-out" run={tryout} />
      {takeout.search && <Calls title="After the takeout (you caused this failure)" run={takeout} />}
    </details>
  );
}

function Calls({ title, run }: { title: string; run: Run }) {
  return (
    <div>
      <h3>{title}</h3>
      {run.search && (
        <p><code>search</code> {run.search.searches.map((s) => `“${s}”`).join(", ")}. {run.search.candidates.length} services returned in {seconds(run.search.ms)}.</p>
      )}
      <div className="scroll">
        <table>
          <thead><tr><th>Route called</th><th>Sent</th><th>Service status</th><th>Time</th><th>Tries</th><th>Result</th></tr></thead>
          <tbody>
            {run.attempts.map((a) => (
              <tr key={a.service}>
                <td><code>{a.routeId}</code></td>
                <td><code>{JSON.stringify(a.request)}</code></td>
                <td>{a.status}</td>
                <td>{seconds(a.ms)}</td>
                <td>{a.tries}</td>
                <td>{VERDICT[a.verdict]}: {a.reason}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
