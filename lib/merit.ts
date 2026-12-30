/**
 * The whole job: find services for a column, make them sit an exam on rows the
 * user knows, let the winner fill the blanks, and check each answer elsewhere.
 * Pure logic: it runs the same in the browser, for an agent, and in tests.
 */
import { askPlace, learnPlace, pageOf, samePlaceName, severalMeanings } from "./evidence";
import { describeRule, examine, leaves, read, type Exam, type Lesson, type Mark, type Rule } from "./learn";
import { fillTemplate, isPage, isWhole } from "./plan";
import { onTopic, type Reply } from "./reply";
import { knownRows, KNOWN_NEEDED, type Table } from "./table";
import { Stopped } from "./stopped";
import type { Ask, Cell, ColumnResult, Confirmer, LogLine, Passed, Ports, Service, Source, Trial } from "./types";
import { canonical, isCountry, kindOf, matches, mentions, plain, tidy, type Kind } from "./value";

/** Services that sit the exam for one column. */
const FREE_SEATS = 6;
const PAID_SEATS = 3;
/** How many should pass: one for the job, and one to step in or give a second opinion. */
const WANTED = 2;
const ONLY_PAID = "Only services that cost credits offer this. Use your own Produck key to try them.";
const NOBODY_ELSE = "No other service got your rows right, so this column is blank.";
/** Known rows used at most. Three are enough unless a service has no answer for one. */
const EXAM_ROWS = 5;
const RETRY_WAIT_MS = 1200;
/** Produck can refuse its paid services for a while. */
const BUSY_WAITS_MS = [1500, 4000, 8000];
/** A free service may ask us to wait this many times. One that asks for longer than this is left out. */
const WAITS = 3;
const LONGEST_WAIT_S = 60;
const REFUSED = "Produck is refusing its paid services right now. It is busy, or this account's credits are used up or on hold. Free services still work. Try again in a few minutes, or use your own key.";

export const searchesFor = (column: string, from: string) => [`${column} of a ${from}`, "look up an encyclopedia article", "search the web"];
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
  /** Free services that asked us to slow down are asked one thing at a time. */
  #slowed = new Map<string, ReturnType<typeof gate>>();
  #replies = new Map<string, Promise<Reply>>();
  #confirmers = new Map<string, Promise<Confirmer[]>>();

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
      const reply = await this.#o.ports.ask(ask, input, this.#o.signal).catch((error): Reply => {
        // One lost call is one service's problem. A limit, a bad key or the user's stop is not.
        this.#o.signal?.throwIfAborted();
        if (error instanceof Stopped) throw error;
        return { ok: false, why: "took too long", again: true, stuck: true, ms: Date.now() - at };
      });
      this.#o.log?.({ at, kind: "call", what: `${ask.template.route_id} for “${input}”`, service: ask.name, ok: reply.ok, note: reply.ok ? "answered" : reply.why, ms: reply.ms, paid: ask.paid });
      return reply;
    };
    const job = (ask.paid ? this.#paid : this.#free)(async (): Promise<Reply> => {
      if (ask.paid && this.#dropped.has(ask.service)) return { ok: false, why: "failed earlier in this list, so it isn't asked again", again: false, ms: 0 };
      const send = () => (this.#slowed.get(ask.service) ?? ((job: () => Promise<Reply>) => job()))(once);
      let reply = await send();
      let again = false;
      for (let waits = 0; !reply.ok && reply.wait && reply.wait <= LONGEST_WAIT_S && !ask.paid && waits < WAITS; waits++) {
        if (!this.#slowed.has(ask.service)) this.#slowed.set(ask.service, gate(1));
        await this.#pause(reply.wait * 1000);
        reply = await send();
      }
      for (let n = 0; !reply.ok && reply.again && !reply.wait; n++) {
        const wait = reply.busy ? (this.#refusing || !patient ? undefined : BUSY_WAITS_MS[n]) : again || ask.paid ? undefined : RETRY_WAIT_MS;
        if (wait === undefined) break;
        if (!reply.busy) again = true;
        await this.#pause(wait);
        reply = await send();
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
    if (!reply.ok) return reply;
    if (isPage(ask.template) && severalMeanings(reply.body)) return { ...reply, body: { type: "disambiguation" }, note: `lists several things called “${input}”` };
    if (!ask.template.body || onTopic(reply.body, input)) return reply;
    return { ok: true, body: {}, note: `found no page that mentions “${input}”`, ms: reply.ms };
  }

  /**
   * The same, and when a page isn't about the right thing, tries the name with its
   * kind: "Apple" is a fruit, "Apple (company)" isn't. Says under which name it asked.
   */
  async #lookUp(ask: Ask, input: string, kind: string, fits: (reply: Extract<Reply, { ok: true }>, as: string) => boolean, patient = true): Promise<{ reply: Reply; as: string }> {
    const reply = await this.#answer(ask, input, patient);
    if (!isPage(ask.template) || !reply.ok || fits(reply, input) || /\)$/.test(input)) return { reply, as: input };
    const as = `${input} (${kind.toLowerCase()})`;
    const again = await this.#answer(ask, as, patient);
    return again.ok && fits(again, as) ? { reply: again, as } : { reply, as: input };
  }

  /**
   * Finds services and examines them. `without` lists services that were taken out.
   * With `later`, the result comes back as soon as somebody has the job. A paid
   * backup is then tested behind it and written into the same result.
   */
  async examineColumn(table: Table, col: number, { without = [], onTrial, later }: { without?: string[]; onTrial?: (t: Trial) => void; later?: (job: Promise<void>) => void } = {}): Promise<ColumnResult> {
    const column = table.columns[col]!;
    const from = table.columns[column.from]!.name;
    const searches = searchesFor(column.name, from);
    const none = (why: string, services: Service[] = [], trials: Trial[] = []): ColumnResult => ({ searches, services, trials, winner: null, backup: null, why });

    const exam = pickRows(knownFor(table, col));
    if (typeof exam === "string") return none(exam);
    const inputs = inputsOf(table, column.from);
    const services = await this.#find({ purpose: "answer", column: column.name, from, inputs }, searches.join(" · "));
    const seated = services.filter((s) => s.asks.length && !without.includes(s.id));
    if (!seated.length) return none(without.length ? NOBODY_ELSE : services.some((s) => s.passedOver === COSTS) ? ONLY_PAID : "Produck has no service we can ask this without an account.", services);

    // Sources that may back answers up sit an exam of their own, alongside. Without one, answers have one source.
    const confirmers = this.#confirmersFor(table, col).catch((error): Confirmer[] => { if (error instanceof Stopped) throw error; return []; });
    confirmers.catch(() => {});
    const trials: Trial[] = [];
    const passed: Passed[] = [];
    let refused = false;
    let paused = false;
    const sit = (group: Service[]) =>
      Promise.all(
        group.map(async (service) => {
          const { trial, pass, busy, held } = await this.#examineService(service, exam, column.name, from, !passed.length);
          refused ||= busy;
          paused ||= held;
          trials.push(trial);
          if (pass) passed.push(pass);
          onTrial?.(trial);
        }),
      );
    // Services that cost nothing go first. Paid ones try only until enough have passed.
    const costs = (s: Service) => s.asks.every((a) => a.paid);
    await sit(seated.filter((s) => !costs(s)).slice(0, FREE_SEATS));
    const paid = seated.filter(costs).slice(0, PAID_SEATS);
    const sitPaid = async () => { while (paid.length && passed.length < WANTED) await sit(paid.splice(0, WANTED - passed.length)); };
    // Somebody already has the job, so a backup is a bonus: running into a limit must not stop the list.
    const bonus = () => sitPaid().catch(() => this.#o.signal?.throwIfAborted());
    const behind = !!later && passed.length === 1 && paid.length > 0;
    if (!behind) await (passed.length ? bonus() : sitPaid());
    // Everyone here got every row right. Prefer services that cost nothing, then one found for this very question, then the faster one.
    const fits = new Set(services.filter((s) => s.fits).map((s) => s.id));
    passed.sort((a, b) => Number(a.ask.paid) - Number(b.ask.paid) || Number(fits.has(b.ask.service)) - Number(fits.has(a.ask.service)) || a.ms - b.ms);
    if (!passed.length) {
      const near = trials.find((t) => t.verdict === "unproven");
      const suspect = suspectRow(trials);
      const why = suspect ?? (near
        ? `${near.name} is close. ${near.why} Fill in one more answer you know.`
        : trials.every((t) => t.verdict === "unavailable")
          ? paused ? PAUSED : refused ? REFUSED : "The services didn't answer. Try again in a minute."
          : without.length ? NOBODY_ELSE : "No service got your rows right, so this column stays blank.");
      return none(why, services, trials);
    }
    const result: ColumnResult = { searches, services, trials, winner: passed[0]!, backup: passed[1] ?? null, why: "" };
    if (later) later(confirmers.then((found) => void (result.confirm = found)));
    else result.confirm = await confirmers;
    if (behind) later(bonus().then(() => void (result.backup = passed[1] ?? null)));
    return result;
  }

  async #examineService(service: Service, rows: Row[], want: string, kind: string, patient: boolean): Promise<{ trial: Trial; pass: Passed | null; busy: boolean; held: boolean }> {
    let best: Trial | null = null;
    let busy = false;
    let held = false;
    for (const ask of service.asks) {
      const lessons: Lesson[] = [];
      let time = 0;
      let exam: Exam | null = null;
      let down = "";
      for (const row of rows) {
        // Only when there is no page under the plain name. A page that merely lacks the answer is what the exam is about.
        const { reply } = await this.#lookUp(ask, row.input, kind, ({ note }) => !note, patient);
        if (!reply.ok) {
          down = `${service.name} ${reply.why}.`;
          busy ||= !!reply.busy;
          held ||= !!reply.paused;
          break;
        }
        lessons.push({ ...row, body: reply.body });
        time += reply.ms;
        if (lessons.length < 2) continue;
        // Stop at the first wrong answer, so a poor service costs two calls. One that passes answers for every row.
        exam = examine(lessons);
        const hopeless = !exam.rules.length && !lessons.some((l) => [l.known, ...(l.also ?? [])].some((k) => says(l.body, k)));
        if (exam.verdict === "wrong" && (exam.rules.length || hopeless)) break;
      }
      const ms = Math.round(time / Math.max(lessons.length, 1));
      const trial: Trial = { service: service.id, name: service.name, route: ask.template.route_id, verdict: exam?.verdict ?? "unavailable", why: exam?.why ?? down, marks: exam?.marks ?? [], checks: exam?.checks ?? [], proven: exam?.proven ?? 0, ms };
      // Going down half way is not a wrong answer.
      if (down && trial.verdict !== "passed") Object.assign(trial, { verdict: "unavailable", why: down });
      if (exam?.verdict === "passed") return { trial, pass: { ask, rules: exam.rules, proven: exam.proven, ms, want, of: kind, gives: kindOf(rows[0]!.known) }, busy, held };
      // A route that couldn't be asked might have been the right one, so the service isn't called wrong.
      const rank = { passed: 3, unproven: 2, unavailable: 1, wrong: 0 };
      if (!best || rank[trial.verdict] > rank[best.verdict]) best = trial;
      // The whole page didn't have it, so its summary won't either. Page services tire quickly.
      if (isPage(ask.template) && isWhole(ask.template.route_id) && trial.verdict === "wrong" && lessons.some((l) => leaves(l.body).next().value)) break;
    }
    return { trial: best!, pass: null, busy, held };
  }

  /** Fills one blank from the winner, or the backup if the winner can't, then lets a second source answer too. */
  async fillCell(table: Table, col: number, input: string, result: ColumnResult, row: { origin?: Source | null; parent?: Parent; /** Gets the answer as soon as it is there, before anyone is asked for a second opinion. */ first?: (cell: Cell) => void } = {}): Promise<Cell> {
    const cell = await this.#fill(table, col, input, result, row);
    // A country looked up from a city is only as sure as the city.
    const { parent } = row;
    if (!parent || !cell.value || parent.state === "confirmed" || cell.state === "doubted") return cell;
    if (parent.state === "doubted") return { ...cell, state: "doubted", why: `${cell.why} It was looked up from ${parent.name}, which is in doubt.` };
    return cell.state === "confirmed" ? { ...cell, state: "single", why: `${cell.why} Only as sure as ${parent.name}, which has one source.` } : cell;
  }

  async #fill(table: Table, col: number, input: string, result: ColumnResult, row: { origin?: Source | null; first?: (cell: Cell) => void }): Promise<Cell> {
    const column = table.columns[col]!;
    const kind = kindOf(table.rows[knownRows(table, col)[0]!]![col]!);
    const blank = (why: string): Cell => ({ value: "", state: "blank", why, source: null, check: null });
    if (!input.trim()) return blank(`Needs ${table.columns[column.from]!.name} first.`);

    const notes: string[] = [];
    let by: Passed | null = null;
    let got: Got | null = null;
    for (const service of [result.winner, result.backup]) {
      if (!service || got) continue;
      const { reply, as } = await this.#lookUp(service.ask, input, table.columns[column.from]!.name, (r, name) => !!readFrom(service, r, name, kind));
      got = reply.ok ? readFrom(service, reply, as, kind) : null;
      if (got) by = service;
      else notes.push(reply.ok ? `${service.ask.name} ${reply.note ?? "had no answer"}.` : `${service.ask.name} ${reply.why}.`);
    }
    if (!got || !by) return blank(notes.join(" ") || "No service passed for this column.");

    // When this came from another cell, that cell's own source often says more than the value kept from it:
    // "San Mateo, California, United States". It is about this very row.
    const hint = wider(row.origin, input);
    if (!hint) {
      row.first?.({ value: got.value, state: "single", why: "Asking a second source…", source: got.source, check: null });
      const check = await this.#confirm(table, col, input, got, by, result);
      return { value: got.value, state: stateOf(check), why: [...notes, verdict(check, input)].join(" "), source: got.source, check };
    }
    const origin = row.origin!;
    const writer = { service: origin.service, name: origin.name, sent: origin.sent, words: origin.words, ms: 0 };
    const wrote = `${origin.name} wrote “${hint.full}”`;
    const apart = (g: Got) => origin.service !== g.source.service && !samePage(origin, g.source);
    if (inLine(hint.full, got.value)) {
      const agrees = apart(got);
      return { value: got.value, state: agrees ? "confirmed" : "single", why: [...notes, agrees ? `${wrote}.` : `${wrote}, but that is the same source.`].join(" "), source: got.source, check: agrees ? { ...writer, agrees, answer: got.value } : null };
    }
    for (const fuller of hint.asks) {
      const reply = await this.#answer(by.ask, fuller);
      const again = reply.ok ? readFrom(by, reply, fuller, kind) : null;
      if (!again || !reply.ok) continue;
      const why = [...notes, `“${input}” alone gave ${got.value}. Asked again as “${fuller}”, because ${wrote}.`].join(" ");
      if (inLine(hint.full, again.value)) {
        // An answer that was already in the question proves nothing.
        const agrees = apart(again) && !inLine(fuller, again.value);
        return { value: again.value, state: agrees ? "confirmed" : "single", why, source: again.source, check: agrees ? { ...writer, agrees, answer: again.value } : null };
      }
      // The fuller words don't hold the answer, but the reply is about that very place. Then anyone else may back it up.
      if (!isAbout(reply.body, again.rule, hint.full)) continue;
      const check = await this.#confirm(table, col, hint.full, again, by, result);
      return { value: again.value, state: stateOf(check), why: `${why} ${verdict(check, fuller)}`, source: again.source, check };
    }
    const last = hint.full.split(",").at(-1)!.trim();
    if (isCountry(canonical(last)) && isCountry(canonical(got.value))) {
      return { ...blank([...notes, `${got.source.name} said ${got.value}, but ${wrote}.`].join(" ")), rejected: got.value, source: got.source, check: { ...writer, agrees: false, answer: last } };
    }
    return { value: got.value, state: "single", why: [...notes, `${wrote}, which doesn't settle it.`].join(" "), source: got.source, check: null };
  }

  /** A second opinion on a paid service is a bonus: a limit there leaves one source, and doesn't stop the list. */
  async #ifPossible(ask: Ask, input: string): Promise<Reply> {
    return this.#answer(ask, input).catch((error): Reply => {
      this.#o.signal?.throwIfAborted();
      if (!ask.paid) throw error;
      return { ok: false, why: error instanceof Error ? error.message : "failed", again: false, ms: 0 };
    });
  }

  /** What somebody else answers. Null when nobody else can: then there is one source. */
  async #confirm(table: Table, col: number, input: string, got: Got, by: Passed, result: ColumnResult): Promise<Cell["check"]> {
    let quoted: Cell["check"] = null;
    // Another service that passed the same exam is the best second opinion.
    const other = [result.winner, result.backup].find((p) => p && p.ask.service !== by.ask.service);
    if (other) {
      const reply = await this.#ifPossible(other.ask, input);
      const second = reply.ok ? readFrom(other, reply, input, kindOf(got.value)) : null;
      if (second) {
        const agrees = matches(second.value, got.value) || samePlaceName(second.value, got.value);
        const check = { service: other.ask.service, name: other.ask.name, sent: second.source.sent, words: second.source.words, ms: second.source.ms, agrees, answer: second.value };
        if (!agrees || !samePage(second.source, got.source)) return check;
        quoted = { ...check, agrees: false, answer: null };
      }
    }
    for (const { ask, place } of result.confirm ?? (await this.#confirmersFor(table, col))) {
      if (ask.service === by.ask.service || ask.service === other?.ask.service) continue;
      const reply = await this.#ifPossible(ask, input);
      if (!reply.ok) continue;
      const base = { service: ask.service, name: ask.name, sent: fillTemplate(ask.template, input), ms: reply.ms };
      if (severalMeanings(reply.body)) return { ...base, words: "", agrees: false, answer: null, meanings: true };
      // An answer about something else is no second opinion.
      if (!onTopic(reply.body, input)) continue;
      const said = askPlace(place, reply.body, got.value);
      if (!said || samePage({ page: pageOf(reply.body, place.path) }, got.source)) continue;
      return { ...base, words: said.words.slice(0, 300), agrees: said.says === "same", answer: said.answer };
    }
    return quoted;
  }

  /** Who may back answers up for this column: only sources that gave the known answer for every exam row, in one same place. */
  #confirmersFor(table: Table, col: number): Promise<Confirmer[]> {
    const { name, from } = table.columns[col]!;
    const kind = table.columns[from]!.name;
    const id = `${name}|${kind}`;
    let job = this.#confirmers.get(id);
    if (!job) {
      job = (async () => {
        const exam = pickRows(knownFor(table, col));
        if (typeof exam === "string") return [];
        const services = await this.#find({ purpose: "confirm", column: name, from: kind, inputs: inputsOf(table, from) }, CONFIRM_SEARCHES.join(" · "));
        const asks = oneEach(services);
        const free = asks.filter((a) => !a.paid).slice(0, 2);
        const tried = [...free, ...asks.filter((a) => a.paid).slice(0, 1)];
        const proven = await Promise.all(tried.map(async (ask): Promise<Confirmer[]> => {
          const lessons: Lesson[] = [];
          for (const row of exam) {
            const reply = await this.#ifPossible(ask, row.input);
            if (!reply.ok) return [];
            if (!onTopic(reply.body, row.input)) return [];
            lessons.push({ ...row, body: reply.body });
          }
          const place = learnPlace(lessons, name);
          return place ? [{ ask, place }] : [];
        }));
        return proven.flat();
      })();
      this.#confirmers.set(id, job);
      job.catch(() => this.#confirmers.delete(id));
    }
    return job;
  }
}

/** The cell a value was looked up from. */
export type Parent = { state: Cell["state"]; name: string };
type Got = { value: string; source: Source; rule: Rule };

/** Reads a service's answer the way it proved in the exam. */
function readFrom(by: Passed, reply: Extract<Reply, { ok: true }>, input: string, kind: Kind): Got | null {
  const found = read(by.rules, reply.body, input);
  const value = found && tidy(found.value, kind);
  if (!found || !value) return null;
  const page = pageOf(reply.body, found.rule.path);
  return { value, rule: found.rule, source: { service: by.ask.service, name: by.ask.name, sent: fillTemplate(by.ask.template, input), words: found.context.slice(0, 300), where: describeRule(found.rule), ms: reply.ms, ...(reply.from && { from: reply.from }), ...(page && { page }) } };
}

const samePage = (a: { page?: string }, b: { page?: string }) => !!a.page && a.page === b.page;
/** Whether one comma part of "San Mateo, California, United States" is this value. */
const inLine = (line: string, value: string) => line.split(",").some((part) => matches(part.trim(), value) || samePlaceName(part.trim(), value));
const stateOf = (check: Cell["check"]): Cell["state"] => (check?.agrees ? "confirmed" : check && (check.answer || check.meanings) ? "doubted" : "single");
const verdict = (check: Cell["check"], input: string) =>
  !check ? "No second source answers this." : check.agrees ? `${check.name} says the same.` : check.meanings ? `There are several things called ${input}, says ${check.name}.` : check.answer ? `${check.name} says ${check.answer}.` : `${check.name} says the same, but from the same page.`;

/** When several services give the same other answer for a row, the row is more likely wrong than all of them. */
function suspectRow(trials: Trial[]): string | null {
  const votes = new Map<string, { mark: Mark; services: number }>();
  for (const { marks } of trials) for (const mark of marks) {
    if (mark.right || mark.answer === null) continue;
    const id = JSON.stringify([mark.input, canonical(mark.answer)]);
    votes.set(id, { mark, services: (votes.get(id)?.services ?? 0) + 1 });
  }
  const most = [...votes.values()].filter((v) => v.services > 1).sort((a, b) => b.services - a.services)[0];
  return most ? `${["", "", "Two", "Three", "Four"][most.services] ?? most.services} services say ${most.mark.answer} for ${most.mark.input}. You said ${most.mark.known}. Check that row.` : null;
}

const inputsOf = (table: Table, from: number) => [...new Set(table.rows.map((r) => r[from]?.trim()).filter((v): v is string => !!v))];
const knownFor = (table: Table, col: number): Row[] => {
  const { from } = table.columns[col]!;
  return knownRows(table, col).map((r) => ({ input: table.rows[r]![from]!, known: table.rows[r]![col]!, also: table.also?.[`${r}:${col}`] ?? [] }));
};

/**
 * Looks across one row. Two answers read from the same reply are about the same
 * thing, so if one is in doubt the other is too, unless somebody else confirmed it.
 */
export function settleRow(cells: (Cell | null | undefined)[], names: string[]): (Cell | null | undefined)[] {
  const reply = (c: Cell) => JSON.stringify(c.source?.sent);
  return cells.map((cell) => {
    if (cell?.state !== "single") return cell;
    const n = cells.findIndex((c) => c && c !== cell && c.state === "doubted" && c.source && reply(c) === reply(cell));
    return n < 0 ? cell : { ...cell, state: "doubted" as const, why: `Comes from the same reply as ${names[n]}, which is in doubt.` };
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

/** "San Mateo, California" is named by a text with both parts in it, wherever they stand. */
const namesAll = (text: string, about: string) => about.split(",").map((p) => p.trim()).filter(Boolean).every((part) => mentions(text, part));

/** Whether the record a rule read from is about this very place: every part of its fuller name is in there. */
function isAbout(body: unknown, rule: Rule, full: string): boolean {
  let record: unknown = body;
  for (const key of rule.path.slice(0, -1)) record = (record as Record<string, unknown> | undefined)?.[key];
  return namesAll([...leaves(record)].filter(([, v]) => typeof v === "string").map(([, v]) => v).join(" | "), full);
}

/** What a source wrote around a value: "Headquarters: Pune, Maharashtra, India" for "Pune". Null when it adds nothing. */
export function wider(origin: Source | null | undefined, value: string): { full: string; asks: string[] } | null {
  const line = origin?.words.split("\n").find((l) => mentions(l, value));
  const full = line?.replace(/^[^:,]{1,30}:\s*/, "").trim();
  if (!full || full.length > 120) return null;
  const parts = full.split(",").map((p) => p.trim()).filter(Boolean);
  if (parts.length < 2 || plain(parts[0]!) !== plain(value)) return null;
  return { full, asks: [...new Set([`${parts[0]}, ${parts[1]}`, `${parts[0]}, ${parts.at(-1)}`])] };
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
