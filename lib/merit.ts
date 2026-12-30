/**
 * The whole job: find services for a column, make them sit an exam on rows the
 * user knows, let the winner fill the blanks, and check each answer elsewhere.
 * Pure logic: it runs the same in the browser, for an agent, and in tests.
 */
import { describeRule, examine, leaves, read, readFurther, type Exam, type Lesson, type Rule } from "./learn";
import { fillTemplate } from "./plan";
import { onTopic, type Reply } from "./reply";
import { knownRows, KNOWN_NEEDED, type Table } from "./table";
import type { Ask, Cell, ColumnResult, LogLine, Passed, Ports, Service, Source, Trial } from "./types";
import { kindOf, matches, mentions, plain, tidy } from "./value";

/** Services that sit the exam for one column. */
const SEATS = 4;
/** How many should pass: one for the job, and one to step in or give a second opinion. */
const WANTED = 2;
const ONLY_PAID = "Only services that cost credits offer this. Use your own Produck key to try them.";
const NOBODY_ELSE = "No other service got your rows right, so this column is blank.";
/** Known rows used at most. Three are enough unless a service has no answer for one. */
const EXAM_ROWS = 5;
const RETRY_WAIT_MS = 1200;
/** Produck can refuse its paid services for a while. */
const BUSY_WAITS_MS = [1500, 4000, 8000];
const REFUSED = "Produck is refusing its paid services right now. It is busy, or this account's credits are used up or on hold. Free services still work. Try again in a few minutes, or use your own key.";

export const searchesFor = (column: string, from: string) => [`${column} of a ${from}`, "search the web"];
export const CONFIRM_SEARCHES = ["look up an encyclopedia article summary", "search the web"];

const PAUSED = "Paid services are paused for now, because several calls failed and each one ties up credits for a day. Free services still work, or use your own key.";

const COSTS = "costs credits";
function withoutPaid(service: Service): Service {
  const asks = service.asks.filter((a) => !a.paid);
  return asks.length === service.asks.length ? service : { ...service, asks, ...(!asks.length && { passedOver: COSTS }) };
}

/** Lets only a few jobs run together. Calls to shared accounts fail when rushed. */
function gate(size: number) {
  let busy = 0;
  const waiting: (() => void)[] = [];
  return async <T>(job: () => Promise<T>): Promise<T> => {
    if (busy >= size) await new Promise<void>((go) => waiting.push(go));
    busy++;
    try {
      return await job();
    } finally {
      busy--;
      waiting.shift()?.();
    }
  };
}

type Options = { ports: Ports; /** Services that cost credits are never asked. */ freeOnly?: boolean; log?: (line: LogLine) => void; signal?: AbortSignal; retryWaitMs?: number };

export class Merit {
  #o: Options;
  #paid = gate(2);
  #free = gate(4);
  /** Set when waiting didn't help, so that the next calls don't all wait as long. */
  #refusing = false;
  /** Paid services that failed. Each failure can tie up credits for a day, so they aren't asked again. */
  #dropped = new Set<string>();
  #replies = new Map<string, Promise<Reply>>();
  #confirmers = new Map<string, Promise<Service[]>>();

  constructor(options: Options) {
    this.#o = options;
  }

  async #find(job: Parameters<Ports["find"]>[0], what: string): Promise<Service[]> {
    const at = Date.now();
    const line = (ok: boolean, note: string): LogLine => ({ at, kind: "search", what, ok, note, ms: Date.now() - at });
    try {
      const found = await this.#o.ports.find(job, this.#o.signal);
      const services = this.#o.freeOnly ? found.map(withoutPaid) : found;
      this.#o.log?.(line(true, `${services.length} services offered, ${services.filter((s) => s.asks.length).length} usable`));
      return services;
    } catch (error) {
      this.#o.log?.(line(false, error instanceof Error ? error.message : "failed"));
      throw error;
    }
  }

  /** Waits, unless the user stops first. */
  #pause(ms: number): Promise<void> {
    const { signal, retryWaitMs } = this.#o;
    return new Promise((done, fail) => {
      const stop = () => { clearTimeout(timer); fail(signal!.reason); };
      const timer = setTimeout(() => { signal?.removeEventListener("abort", stop); done(); }, retryWaitMs ?? ms);
      if (signal?.aborted) stop();
      else signal?.addEventListener("abort", stop, { once: true });
    });
  }

  /** Asks once per question, remembers the reply, and tries again when a slower try can help. */
  #ask(ask: Ask, input: string, patient = true): Promise<Reply> {
    if (ask.paid && this.#o.freeOnly) return Promise.resolve({ ok: false, why: "costs credits, so it needs your own Produck key", again: false, ms: 0 });
    const id = `${JSON.stringify(ask.template)}|${input}`;
    const known = this.#replies.get(id);
    if (known) return known;
    const once = async (): Promise<Reply> => {
      const at = Date.now();
      const reply = await this.#o.ports.ask(ask, input, this.#o.signal);
      this.#o.log?.({ at, kind: "call", what: `${ask.template.route_id} for “${input}”`, service: ask.name, ok: reply.ok, note: reply.ok ? "answered" : reply.why, ms: reply.ms, paid: ask.paid });
      return reply;
    };
    const job = (ask.paid ? this.#paid : this.#free)(async (): Promise<Reply> => {
      if (ask.paid && this.#dropped.has(ask.service)) return { ok: false, why: "failed earlier in this list, so it isn't asked again", again: false, ms: 0 };
      let reply = await once();
      let again = false;
      for (let n = 0; !reply.ok && reply.again; n++) {
        const wait = reply.busy ? (this.#refusing || !patient ? undefined : BUSY_WAITS_MS[n]) : again || ask.paid ? undefined : RETRY_WAIT_MS;
        if (wait === undefined) break;
        if (!reply.busy) again = true;
        await this.#pause(wait);
        reply = await once();
      }
      if (ask.paid && !reply.ok && reply.stuck) this.#dropped.add(ask.service);
      if (ask.paid) this.#refusing = !reply.ok && !!reply.busy;
      return reply;
    });
    this.#replies.set(id, job);
    // A failure is not an answer, so the next question may try again.
    job.then((r) => { if (!r.ok) this.#replies.delete(id); }, () => this.#replies.delete(id));
    return job;
  }

  /** An answer to a question put in words counts only when something in the reply names the thing asked about. */
  async #answer(ask: Ask, input: string, patient = true): Promise<Reply> {
    const reply = await this.#ask(ask, input, patient);
    if (!reply.ok || !ask.template.body || onTopic(reply.body, input)) return reply;
    return { ok: true, body: {}, note: `found no page that mentions “${input}”`, ms: reply.ms };
  }

  /**
   * Finds services and examines them. `without` lists services that were taken out.
   * With `later`, the result comes back as soon as somebody has the job. A paid
   * backup is then tested behind it and written into the same result.
   */
  async examineColumn(table: Table, col: number, { without = [], onTrial, later }: { without?: string[]; onTrial?: (t: Trial) => void; later?: (job: Promise<void>) => void } = {}): Promise<ColumnResult> {
    const column = table.columns[col]!;
    const from = table.columns[column.from]!.name;
    const rows = knownRows(table, col).map((r) => ({ input: table.rows[r]![column.from]!, known: table.rows[r]![col]!, also: table.also?.[`${r}:${col}`] ?? [] }));
    const searches = searchesFor(column.name, from);
    const none = (why: string, services: Service[] = [], trials: Trial[] = []): ColumnResult => ({ searches, services, trials, winner: null, backup: null, why });

    const exam = pickRows(rows);
    if (typeof exam === "string") return none(exam);
    const inputs = [...new Set(table.rows.map((r) => r[column.from]?.trim()).filter((v): v is string => !!v))];
    const services = await this.#find({ purpose: "answer", column: column.name, from, inputs }, searches.join(" · "));
    const seated = services.filter((s) => s.asks.length && !without.includes(s.id)).slice(0, SEATS);
    if (!seated.length) return none(without.length ? NOBODY_ELSE : services.some((s) => s.passedOver === COSTS) ? ONLY_PAID : "Produck has no service we can ask this without an account.", services);

    // Looked for alongside the exam, so that nobody waits for it. Without one, answers are only marked unconfirmed.
    const confirmers = this.#confirmersFor(column.name, from, inputs).catch(() => [] as Service[]);
    const trials: Trial[] = [];
    const passed: Passed[] = [];
    let refused = false;
    let paused = false;
    const sit = (group: Service[]) =>
      Promise.all(
        group.map(async (service) => {
          const { trial, pass, busy, held } = await this.#examineService(service, exam, !passed.length);
          refused ||= busy;
          paused ||= held;
          trials.push(trial);
          if (pass) passed.push(pass);
          onTrial?.(trial);
        }),
      );
    // Services that cost nothing go first. Paid ones try only until enough have passed.
    const costs = (s: Service) => s.asks.every((a) => a.paid);
    await sit(seated.filter((s) => !costs(s)));
    const paid = seated.filter(costs);
    const sitPaid = async () => { while (paid.length && passed.length < WANTED) await sit(paid.splice(0, WANTED - passed.length)); };
    // Somebody already has the job, so a backup is a bonus: running into a limit must not stop the list.
    const bonus = () => sitPaid().catch(() => this.#o.signal?.throwIfAborted());
    const behind = !!later && passed.length === 1 && paid.length > 0;
    if (!behind) await (passed.length ? bonus() : sitPaid());
    // Everyone here got every row right. Prefer services that cost nothing, then the faster one.
    passed.sort((a, b) => Number(a.ask.paid) - Number(b.ask.paid) || a.ms - b.ms);
    if (!passed.length) {
      const near = trials.find((t) => t.verdict === "unproven");
      const why = near
        ? `${near.name} is close. ${near.why} Fill in one more answer you know.`
        : trials.every((t) => t.verdict === "unavailable")
          ? paused ? PAUSED : refused ? REFUSED : "The services didn't answer. Try again in a minute."
          : without.length ? NOBODY_ELSE : "No service got your rows right, so this column stays blank.";
      return none(why, services, trials);
    }
    const result: ColumnResult = { searches, services, trials, winner: passed[0]!, backup: passed[1] ?? null, why: "", confirm: oneEach(await confirmers) };
    if (behind) later(bonus().then(() => void (result.backup = passed[1] ?? null)));
    return result;
  }

  async #examineService(service: Service, rows: Row[], patient: boolean): Promise<{ trial: Trial; pass: Passed | null; busy: boolean; held: boolean }> {
    let best: Trial | null = null;
    let busy = false;
    let held = false;
    for (const ask of service.asks) {
      const lessons: Lesson[] = [];
      let time = 0;
      let exam: Exam | null = null;
      let down = "";
      for (const row of rows) {
        const reply = await this.#answer(ask, row.input, patient);
        if (!reply.ok) {
          down = `${service.name} ${reply.why}.`;
          busy ||= !!reply.busy;
          held ||= !!reply.paused;
          break;
        }
        lessons.push({ ...row, body: reply.body });
        time += reply.ms;
        if (lessons.length < 2) continue;
        // Stop as soon as the result is clear, so a poor service costs two calls, not five.
        exam = examine(lessons);
        const hopeless = !exam.rules.length && !lessons.some((l) => [l.known, ...(l.also ?? [])].some((k) => says(l.body, k)));
        if (exam.verdict === "passed" || (exam.verdict === "wrong" && (exam.rules.length || hopeless))) break;
      }
      const ms = Math.round(time / Math.max(lessons.length, 1));
      const trial: Trial = { service: service.id, name: service.name, route: ask.template.route_id, verdict: exam?.verdict ?? "unavailable", why: exam?.why ?? down, marks: exam?.marks ?? [], proven: exam?.proven ?? 0, ms };
      // Going down half way is not a wrong answer.
      if (down && trial.verdict !== "passed") Object.assign(trial, { verdict: "unavailable", why: down });
      if (exam?.verdict === "passed") return { trial, pass: { ask, rules: exam.rules, proven: exam.proven, ms }, busy, held };
      const rank = { passed: 3, unproven: 2, wrong: 1, unavailable: 0 };
      if (!best || rank[trial.verdict] > rank[best.verdict]) best = trial;
    }
    return { trial: best!, pass: null, busy, held };
  }

  /** Fills one blank from the winner, or the backup if the winner can't, then looks for a second source. */
  async fillCell(table: Table, col: number, input: string, result: ColumnResult, row: { subject?: string; origin?: Source | null } = {}): Promise<Cell> {
    const column = table.columns[col]!;
    const kind = kindOf(table.rows[knownRows(table, col)[0]!]![col]!);
    const blank = (why: string): Cell => ({ value: "", state: "blank", why, source: null, check: null });
    if (!input.trim()) return blank(`Needs ${table.columns[column.from]!.name} first.`);

    const notes: string[] = [];
    let answered: { by: Passed; value: string; source: Source } | null = null;
    for (const service of [result.winner, result.backup]) {
      if (!service) continue;
      const reply = await this.#answer(service.ask, input);
      const found = reply.ok ? read(service.rules, reply.body, input) : null;
      const value = found && tidy(found.value, kind);
      if (reply.ok && found && value) {
        answered = { by: service, value, source: { service: service.ask.service, name: service.ask.name, sent: fillTemplate(service.ask.template, input), words: found.context.slice(0, 300), where: describeRule(found.rule), ms: reply.ms, ...(reply.from && { from: reply.from }) } };
        break;
      }
      notes.push(reply.ok ? `${service.ask.name} ${reply.note ?? "had no answer"}.` : `${service.ask.name} ${reply.why}.`);
    }
    if (!answered) {
      const further = await this.#further(column.name, table.columns[column.from]!.name, input, kind, result, row.subject);
      return further ?? blank(notes.join(" ") || "No service passed for this column.");
    }

    // When this came from another cell, that cell's own source often says more than the value kept from it:
    // "San Mateo, California, United States". It is about this very row, so it is the best check there is.
    const hint = wider(row.origin, input);
    if (hint) {
      const checkedBy = { service: row.origin!.service, name: row.origin!.name, sent: row.origin!.sent, words: row.origin!.words, ms: 0 };
      if (says(hint.full, answered.value)) {
        return { value: answered.value, state: "confirmed", why: [...notes, `${checkedBy.name} wrote “${hint.full}”.`].join(" "), source: answered.source, check: { ...checkedBy, agrees: true, answer: answered.value } };
      }
      for (const fuller of hint.asks) {
        const reply = await this.#answer(answered.by.ask, fuller);
        const found = reply.ok ? read(answered.by.rules, reply.body, fuller) : null;
        const value = found && tidy(found.value, kind);
        if (!reply.ok || !found || !value) continue;
        const why = [...notes, `“${input}” alone gave ${answered.value}. Asked again as “${fuller}”, because ${checkedBy.name} wrote “${hint.full}”.`].join(" ");
        const source = { service: answered.source.service, name: answered.source.name, sent: fillTemplate(answered.by.ask.template, fuller), words: found.context.slice(0, 300), where: describeRule(found.rule), ms: reply.ms, ...(reply.from && { from: reply.from }) };
        if (says(hint.full, value)) return { value, state: "confirmed", why, source, check: { ...checkedBy, agrees: true, answer: value } };
        // The fuller words don't hold the answer, but the reply is about that very place. Then anyone else may back it up.
        if (!isAbout(reply.body, found.rule, hint.full)) continue;
        const check = await this.#confirm(column.name, table.columns[column.from]!.name, hint.full, value, answered.by, result);
        return { value, state: check?.agrees ? "confirmed" : "unconfirmed", why: `${why} ${verdict(check)}`, source, check };
      }
      // The row's own source points somewhere else, and asking again didn't settle it. Say so instead of hunting for support.
      const why = [...notes, `${checkedBy.name} wrote “${hint.full}”, which doesn't say ${answered.value}.`].join(" ");
      return { value: answered.value, state: "unconfirmed", why, source: answered.source, check: { ...checkedBy, agrees: false, answer: null } };
    }

    const check = await this.#confirm(column.name, table.columns[column.from]!.name, input, answered.value, answered.by, result, row.subject);
    const why = [...notes, verdict(check)].join(" ");
    return { value: answered.value, state: check?.agrees ? "confirmed" : "unconfirmed", why, source: answered.source, check };
  }

  /** Last resort: an answer lower in the winner's reply, kept only if somebody else says the same. */
  async #further(column: string, from: string, input: string, kind: ReturnType<typeof kindOf>, result: ColumnResult, subject?: string): Promise<Cell | null> {
    const { winner } = result;
    const reply = winner && (await this.#answer(winner.ask, input));
    const found = reply?.ok ? readFurther(winner!.rules, reply.body, input) : null;
    const value = found && tidy(found.value, kind);
    if (!winner || !reply?.ok || !found || !value) return null;
    const check = await this.#confirm(column, from, input, value, winner, result, subject);
    if (!check?.agrees) return null;
    const source = { service: winner.ask.service, name: winner.ask.name, sent: fillTemplate(winner.ask.template, input), words: found.context.slice(0, 300), where: describeRule(found.rule), ms: reply.ms, ...(reply.from && { from: reply.from }) };
    return { value, state: "confirmed", why: `This was further down ${winner.ask.name}'s reply than usual, so it only counts because ${check.name} says the same.`, source, check };
  }

  /** A second opinion is a bonus too: a limit leaves the answer unconfirmed, and doesn't stop the list. */
  async #ifPossible(job: Promise<Reply>): Promise<Reply> {
    return job.catch((error): Reply => {
      this.#o.signal?.throwIfAborted();
      return { ok: false, why: error instanceof Error ? error.message : "failed", again: false, ms: 0 };
    });
  }

  async #confirm(column: string, from: string, input: string, value: string, by: Passed, result: ColumnResult, subject?: string): Promise<Cell["check"]> {
    let doubt: Cell["check"] = null;
    // Another service that passed the same exam is the best second opinion.
    const other = [result.winner, result.backup].find((p) => p && p.ask.service !== by.ask.service);
    if (other) {
      const reply = await this.#ifPossible(this.#answer(other.ask, input));
      const found = reply.ok ? read(other.rules, reply.body, input) : null;
      if (reply.ok && found) {
        const answer = tidy(found.value, kindOf(value));
        const check = { service: other.ask.service, name: other.ask.name, sent: fillTemplate(other.ask.template, input), words: found.context.slice(0, 300), ms: reply.ms, agrees: matches(found.value, value), answer };
        if (check.agrees) return check;
        doubt = check;
      }
    }
    // Otherwise look for the answer, word for word, in what someone else says about the same thing.
    const sources = result.confirm?.length ? result.confirm : oneEach(await this.#confirmersFor(column, from, [input]).catch(() => []));
    const used = new Set([by.ask.service, other?.ask.service]);
    const asks = sources.filter((a) => !used.has(a.service));
    for (const ask of [asks.find((a) => !a.paid), asks.find((a) => a.paid)]) {
      if (!ask) continue;
      // A search can take the whole row's subject, so that "San Mateo" means the one this company is in.
      const about = subject && ask.template.body ? `${subject} ${input}` : input;
      const reply = await this.#ifPossible(this.#ask(ask, about));
      if (!reply.ok) continue;
      const words = saysOf(reply.body, input, value);
      if (words) return { service: ask.service, name: ask.name, sent: fillTemplate(ask.template, about), words, ms: reply.ms, agrees: true, answer: value };
    }
    return doubt;
  }

  #confirmersFor(column: string, from: string, inputs: string[]): Promise<Service[]> {
    const id = `${column}|${from}`;
    let job = this.#confirmers.get(id);
    if (!job) {
      job = this.#find({ purpose: "confirm", column, from, inputs }, CONFIRM_SEARCHES.join(" · "));
      this.#confirmers.set(id, job);
      job.catch(() => this.#confirmers.delete(id));
    }
    return job;
  }
}

/**
 * Looks across one row. Two answers read from the same reply are about the same
 * thing, so if one is in doubt the other is too, unless a lookup confirmed it.
 * A web search doesn't count here: it finds support for anything with that name.
 */
export function settleRow(cells: (Cell | null | undefined)[], names: string[]): (Cell | null | undefined)[] {
  const reply = (c: Cell) => JSON.stringify(c.source?.sent);
  return cells.map((cell) => {
    if (cell?.state !== "confirmed" || !cell.check?.sent.body || cell.check.ms === 0) return cell;
    const n = cells.findIndex((c) => c && c !== cell && c.state === "unconfirmed" && c.source && reply(c) === reply(cell));
    return n < 0 ? cell : { ...cell, state: "unconfirmed" as const, why: `Comes from the same reply as ${names[n]}, which is in doubt.` };
  });
}

/** The sentence in a reply that states a value, or null. */
export function says(body: unknown, value: string): string | null {
  for (const [, leaf] of leaves(body)) {
    if (typeof leaf === "number" ? !matches(leaf, value) : typeof leaf !== "string" || !mentions(leaf, value)) continue;
    const text = String(leaf);
    const part = text.split(/(?<=[.!?])\s+|\n/).find((s) => mentions(s, value)) ?? text;
    return part.trim().slice(0, 300);
  }
  return null;
}

const oneEach = (services: Service[]): Ask[] => services.flatMap((s) => s.asks.slice(0, 1)).sort((a, b) => Number(a.paid) - Number(b.paid));

const verdict = (check: Cell["check"]) => (check?.agrees ? `${check.name} says the same.` : check?.answer ? `${check.name} says ${check.answer}.` : "No second source backs this up.");

/** "San Mateo, California" is named by a text with both parts in it, wherever they stand. */
const namesAll = (text: string, about: string) => about.split(",").map((p) => p.trim()).filter(Boolean).every((part) => mentions(text, part));

/** Whether the record a rule read from is about this very place: every part of its fuller name is in there. */
function isAbout(body: unknown, rule: Rule, full: string): boolean {
  let record: unknown = body;
  for (const key of rule.path.slice(0, -1)) record = (record as Record<string, unknown> | undefined)?.[key];
  return namesAll([...leaves(record)].filter(([, v]) => typeof v === "string").map(([, v]) => v).join(" | "), full);
}

/** Like `says`, but only in a piece of text that is also about the thing asked for. */
function saysOf(body: unknown, about: string, value: string): string | null {
  for (const [, leaf] of leaves(body)) {
    if (typeof leaf === "string" && namesAll(leaf, about) && mentions(leaf, value)) return says(leaf, value);
  }
  return null;
}

/** What a source wrote around a value: "Headquarters: Pune, Maharashtra, India" for "Pune". Null when it adds nothing. */
export function wider(origin: Source | null | undefined, value: string): { full: string; asks: string[] } | null {
  const line = origin?.words.split("\n").find((l) => mentions(l, value));
  const full = line?.replace(/^[^:,]{1,30}:\s*/, "").trim();
  if (!full || full.length > 120) return null;
  const parts = full.split(",").map((p) => p.trim()).filter(Boolean);
  if (parts.length < 2 || plain(parts[0]!) !== plain(value)) return null;
  return { full, asks: [...new Set([`${parts[0]}, ${parts.at(-1)}`, `${parts[0]}, ${parts[1]}`])] };
}

type Row = { input: string; known: string; also: string[] };

/** Known rows in exam order, two different answers first. Returns what the user should do when there aren't enough. */
export function pickRows(rows: Row[]): Row[] | string {
  if (rows.length < KNOWN_NEEDED) return `Fill in ${KNOWN_NEEDED - rows.length} more ${KNOWN_NEEDED - rows.length === 1 ? "answer" : "answers"} you know.`;
  const a = rows[0]!;
  const b = rows.find((r) => plain(r.known) !== plain(a.known));
  if (!b) return "Your answers are all the same, so they can't show who is right. Add a different one.";
  return [a, b, ...rows.filter((r) => r !== a && r !== b)].slice(0, EXAM_ROWS);
}
