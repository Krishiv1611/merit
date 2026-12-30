/**
 * Works out where a service keeps its answer, from replies about things the
 * user already knows. Plain code: no AI, and no knowledge of any service.
 */
import { isShrug, kindOf, matches, plain, tidy } from "./value";

export type Rule = {
  /** Keys to follow into the reply. "{input}" stands for the thing that was looked up. */
  path: string[];
  /** The answer is on a "Label: value" line inside that text. */
  label?: string;
  /** Only the part before the first comma, as in "Bangalore, Karnataka, India". */
  first?: true;
  /** The first year in the text, as in "23 April 2006". */
  year?: true;
  /** The user's answers have no digits, so a part with digits, such as a street, is no answer. */
  words?: true;
  /** The user's answers never repeat the question, so a reply that does is no answer. */
  fresh?: true;
};
export type Lesson = { input: string; known: string; also?: string[]; body: unknown };
export type Found = { value: string; context: string };

const INPUT = "{input}";
const MAX_LEAVES = 4000;
/** Some services repeat the question back. Finding the answer there would prove nothing. */
const ECHO = /^(query|request|input|search_?queries)$/i;
const LINE = /^[^\p{L}\n]*(\p{L}[\p{L} ]{1,28}):[ \t]*(\S.*)$/u;
const YEAR = /\b(1[5-9]\d\d|20\d\d|2100)\b/;
const beforeComma = (v: string) => v.split(",")[0]!.trim();

export function* leaves(root: unknown): Generator<[string[], unknown]> {
  const stack: [string[], unknown][] = [[[], root]];
  for (let seen = 0; stack.length && seen < MAX_LEAVES; ) {
    const [path, value] = stack.pop()!;
    if (value && typeof value === "object") {
      const entries = Object.entries(value).reverse();
      for (const [k, v] of entries) if (!ECHO.test(k)) stack.push([[...path, k], v]);
    } else {
      seen++;
      yield [path, value];
    }
  }
}

const isKnown = (got: unknown, { known, also = [] }: Pick<Lesson, "known" | "also">, exact = false) => [known, ...also].some((k) => matches(got, k, exact));

/** Every place the known answer appears, spelled the way the user spells it. Lists count only by their first entry: "third result" is luck, not a rule. */
function findRules(lesson: Lesson): Rule[] {
  const { input, body, known, also = [] } = lesson;
  const rules: Rule[] = [];
  for (const [keys, value] of leaves(body)) {
    if (keys.some((k) => /^\d+$/.test(k) && k !== "0")) continue;
    const path = keys.map((k) => (k.toLowerCase() === input.toLowerCase() ? INPUT : k));
    if (isKnown(value, lesson, true)) rules.push({ path });
    if (typeof value !== "string") continue;
    const year = YEAR.exec(value)?.[0];
    if (year && year !== value.trim() && value.length < 200 && [known, ...also].includes(year)) rules.push({ path, year: true });
    if (value.includes(",") && value.length < 120 && isKnown(beforeComma(value), lesson, true)) rules.push({ path, first: true });
    for (const line of value.split("\n")) {
      const m = LINE.exec(line);
      if (!m) continue;
      if (isKnown(m[2], lesson, true)) rules.push({ path, label: m[1]! });
      else if (m[2]!.includes(",") && isKnown(beforeComma(m[2]!), lesson, true)) rules.push({ path, label: m[1]!, first: true });
    }
  }
  return rules;
}

/** Follows one rule into a reply. Returns the answer as the service wrote it, and the text it came from. */
export function readRule(rule: Rule, body: unknown, input: string): Found | null {
  let at: unknown = body;
  for (const key of rule.path) {
    if (!at || typeof at !== "object") return null;
    const real = key === INPUT ? Object.keys(at).find((k) => k.toLowerCase() === input.toLowerCase()) : key;
    if (real === undefined || !Object.hasOwn(at, real)) return null;
    at = (at as Record<string, unknown>)[real];
  }
  if (at === null || at === undefined || typeof at === "object" || typeof at === "boolean") return null;
  const text = String(at).trim();
  if (isShrug(text)) return null;
  const pick = (v: string, context: string): Found | null => {
    const value = rule.year ? (YEAR.exec(v)?.[0] ?? "") : (rule.first ? beforeComma(v) : v).trim();
    return value && !(rule.words && /\d/.test(value)) && !(rule.fresh && plain(value) === plain(input)) ? { value, context } : null;
  };
  if (!rule.label) return pick(text, text);
  for (const line of text.split("\n")) {
    const m = LINE.exec(line);
    if (m?.[1] === rule.label) return pick(m[2]!, line.trim());
  }
  return null;
}

/** Tries rules in order and takes the first that finds something. */
export function read(rules: Rule[], body: unknown, input: string): (Found & { rule: Rule }) | null {
  for (const rule of rules) {
    const found = readRule(rule, body, input);
    if (!found) continue;
    // Say "up to the comma" only where there was one.
    const { first, ...whole } = rule;
    return { ...found, rule: first && found.context.includes(",") ? rule : whole };
  }
  return null;
}

const weight = (r: Rule) => r.path.length * 2 + (r.label ? 1 : 0) + (r.first ? 1 : 0) + (r.year ? 1 : 0);

export type Mark = { input: string; known: string; answer: string | null; right: boolean };
/** One known row, answered by a rule learned from the other rows only. */
export type Check = { input: string; answer: string | null; right: boolean };
/**
 * passed: at least one row right by a rule that never saw it, and nothing wrong.
 * wrong: it got a row wrong, or its replies never hold the answers.
 * unproven: nothing wrong yet, but more known rows are needed to be sure.
 */
export type Exam = { verdict: "passed" | "wrong" | "unproven"; rules: Rule[]; marks: Mark[]; checks: Check[]; proven: number; why: string };

/** A service may have no answer for this many known rows. A wrong answer is never allowed. */
const GAPS = 1;

const mark = (rules: Rule[], lesson: Lesson): Mark => {
  const { input, known, body } = lesson;
  const answer = read(rules, body, input)?.value ?? null;
  return { input, known, answer: answer === null ? null : (tidy(answer, kindOf(known)) ?? answer.slice(0, 80)), right: answer !== null && isKnown(answer, lesson) };
};

/** Learns from two rows. One rule if possible, otherwise two in order: some services answer in one of two places. */
function teach(a: Lesson, b: Lesson): Rule[] | null {
  const unique = new Map<string, Rule>();
  for (const rule of [...findRules(a), ...findRules(b)]) unique.set(JSON.stringify(rule), rule);
  const pool = [...unique.values()].sort((x, y) => weight(x) - weight(y)).slice(0, 40);
  const holds = (rules: Rule[]) => mark(rules, a).right && mark(rules, b).right;
  const one = pool.find((r) => holds([r]));
  if (one) return [one];
  for (const x of pool) for (const y of pool) if (x !== y && holds([x, y])) return [x, y];
  return null;
}

/** The rules that the first two rows with different answers can teach, in the form these rows' answers have. */
function learnFrom(lessons: Lesson[]): Rule[] | null {
  const answers = lessons.flatMap((l) => [l.known, ...(l.also ?? [])]);
  const text = answers.every((k) => kindOf(k) === "text");
  // The user writes "Kyoto", never "Kyoto, Japan" or "11-1 Kamitoba", so an answer is cut to match, or is none.
  const form = { ...(text && answers.every((k) => !k.includes(",")) && { first: true as const }), ...(text && answers.every((k) => !/\d/.test(k)) && { words: true as const }), ...(lessons.every((l) => plain(l.input) !== plain(l.known)) && { fresh: true as const }) };
  for (let j = 1; j < lessons.length; j++) {
    for (let i = 0; i < j; i++) {
      const taught = plain(lessons[i]!.known) !== plain(lessons[j]!.known) ? teach(lessons[i]!, lessons[j]!) : null;
      if (taught) return taught.map((r): Rule => ({ ...r, ...form }));
    }
  }
  return null;
}

/**
 * The exam. One rule has to fit every row. On top of that, each row is checked
 * with a rule learned from the other rows alone, so no row vouches for itself.
 */
export function examine(all: Lesson[]): Exam {
  const lessons = all.filter((l, n) => all.findIndex((x) => plain(x.input) === plain(l.input)) === n);
  const rules = learnFrom(lessons);
  if (rules) {
    const marks = lessons.map((l) => mark(rules, l));
    const checks = lessons.flatMap((lesson, n): Check[] => {
      const others = learnFrom(lessons.filter((_, i) => i !== n));
      if (!others) return [];
      const { input, answer, right } = mark(others, lesson);
      return [{ input, answer, right }];
    });
    const proven = checks.filter((c) => c.right).length;
    const said = [...marks, ...checks].find((m) => !m.right && m.answer !== null);
    const gaps = marks.filter((m) => m.answer === null);
    const exam = { rules, marks, checks, proven };
    if (said) return { ...exam, verdict: "wrong", why: `Said ${said.answer} for ${said.input}. You said ${lessons.find((l) => l.input === said.input)!.known}.` };
    if (gaps.length > GAPS) return { ...exam, verdict: "wrong", why: `Had no answer for ${gaps.map((m) => m.input).join(" or ")}.` };
    const gap = gaps[0] ? `Had no answer for ${gaps[0].input}.` : "";
    return proven ? { ...exam, verdict: "passed", why: gap } : { ...exam, verdict: "unproven", why: gap || "Right so far." };
  }
  // Nothing fits two rows. Show what its likeliest place says for the row it gets wrong.
  const first = lessons.flatMap(findRules).sort((x, y) => weight(x) - weight(y)).find((r) => lessons.some((l) => mark([r], l).right));
  const marks = lessons.map((l) => mark(first ? [first] : [], l));
  const wrong = marks.find((m) => !m.right && m.answer !== null);
  return { verdict: "wrong", rules: [], marks, checks: [], proven: 0, why: wrong ? `Said ${wrong.answer} for ${wrong.input}. You said ${wrong.known}.` : "Its replies don't contain your answers." };
}

/** "results.0.country", or 'the "Website" line in results.0.content' */
export const describeRule = (rule: Rule) => {
  const path = rule.path.join(".") || "the reply";
  return `${rule.label ? `the “${rule.label}” line in ${path}` : path}${rule.first ? ", up to the comma" : ""}${rule.year ? ", the year" : ""}`;
};
