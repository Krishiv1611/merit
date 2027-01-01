import run from "@/data/mixed-call.json";

/** One real call, as the agent wrote it. What only reads went through. What sends was held. */
export function Inside() {
  const kind = (line: string) => (line.includes("frankfurter:get:") ? "went" : line.includes("resend:post:") ? "held" : undefined);
  return (
    <section className="take" id="inside">
      <h2 className="then">One call. Two decisions.</h2>
      <p>Your agent asks to run <code>execute</code>. You can&rsquo;t see that it looks something up <b>and</b> sends something. This is a real one, written by Codex:</p>
      <ol className="inside" aria-label="The code that Codex sent">
        {run.code.split("\n").map((line, i) => {
          const k = kind(line);
          return (
            <li key={i} data-k={k}>
              <code>{line}</code>
              {k && <span>{k === "went" ? "Lookup. Went through: 93.56" : "Email. Waits for you"}</span>}
            </li>
          );
        })}
      </ol>
      <details>
        <summary>What the person saw, and what Codex said</summary>
        <article className="letter real">
          <h3 className="over">{run.card.who}</h3>
          <p className="subject">{run.card.subject}</p>
          <p className="lines">{run.card.text}</p>
          <ul className="plain">{run.card.numbers.filter((n, i, all) => n.text.length > 2 && !/^20\d\d$/.test(n.text) && all.findIndex((m) => m.text === n.text) === i || n.text === "49").map((n) => <li key={n.text}><b>{n.text}</b> {n.says}</li>)}</ul>
          <span className="stamp">NOT SENT</span>
        </article>
        <p className="lines">&ldquo;{run.says.replace(/\*\*/g, "")}&rdquo;</p>
      </details>
    </section>
  );
}
