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
};
export type Lesson = { input: string; known: string; also?: string[]; body: unknown };
export type Found = { value: string; context: string };

const INPUT = "{input}";
const MAX_LEAVES = 4000;
/** Some services repeat the question back. Finding the answer there would prove nothing. */
const ECHO = /^(query|request|input|search_?queries)$/i;
const LINE = /^[^\p{L}\n]*(\p{L}[\p{L} ]{1,28}):[ \t]*(\S.*)$/u;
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
  const { input, body } = lesson;
  const rules: Rule[] = [];
  for (const [keys, value] of leaves(body)) {
    if (keys.some((k) => /^\d+$/.test(k) && k !== "0")) continue;
    const path = keys.map((k) => (k.toLowerCase() === input.toLowerCase() ? INPUT : k));
    if (isKnown(value, lesson, true)) rules.push({ path });
    if (typeof value !== "string") continue;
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
  if (!rule.label) return text ? { value: rule.first ? beforeComma(text) : text, context: text } : null;
  for (const line of text.split("\n")) {
    const m = LINE.exec(line);
    if (m?.[1] === rule.label) return { value: (rule.first ? beforeComma(m[2]!) : m[2]!).trim(), context: line.trim() };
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

/**
 * Looks for the same labelled line further down a list of results. The exam never
 * proved this place, so whoever uses it must have the answer backed up elsewhere.
 */
export function readFurther(rules: Rule[], body: unknown, input: string): (Found & { rule: Rule }) | null {
  for (const rule of rules) {
    const spot = rule.label ? rule.path.indexOf("0") : -1;
    if (spot < 0) continue;
    for (let n = 1; n < 10; n++) {
      const further = { ...rule, path: rule.path.with(spot, String(n)) };
      const found = readRule(further, body, input);
      if (found) return { ...found, rule: further };
    }
  }
  return null;
}

const weight = (r: Rule) => r.path.length * 2 + (r.label ? 1 : 0) + (r.first ? 1 : 0);

export type Mark = { input: string; known: string; answer: string | null; right: boolean };
/**
 * passed: at least one row right that it did not learn from, and nothing wrong.
 * wrong: it got a row wrong, or its replies never hold the answers.
 * unproven: nothing wrong yet, but more known rows are needed to be sure.
 */
export type Exam = { verdict: "passed" | "wrong" | "unproven"; rules: Rule[]; marks: Mark[]; proven: number; why: string };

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

/**
 * The exam. The first two rows that a rule can be learned from teach it, and
 * the other rows only score it. The rule is fixed before the others are looked at.
 */
export function examine(lessons: Lesson[]): Exam {
  const differ = (a: Lesson, b: Lesson) => plain(a.known) !== plain(b.known);
  const short = lessons.every((l) => [l.known, ...(l.also ?? [])].every((k) => kindOf(k) === "text" && !k.includes(",")));
  for (let j = 1; j < lessons.length; j++) {
    for (let i = 0; i < j; i++) {
      const taught = differ(lessons[i]!, lessons[j]!) ? teach(lessons[i]!, lessons[j]!) : null;
      if (!taught) continue;
      // The user writes "Kyoto", never "Kyoto, Japan", so an answer with more after a comma is cut to match.
      const rules = short ? taught.map((r): Rule => ({ ...r, first: true })) : taught;
      const marks = lessons.map((l) => mark(rules, l));
      const proven = marks.filter((m, n) => m.right && n !== i && n !== j).length;
      const wrong = marks.find((m) => !m.right && m.answer !== null);
      const gaps = marks.filter((m) => m.answer === null);
      if (wrong) return { verdict: "wrong", rules, marks, proven, why: `Said ${wrong.answer} for ${wrong.input}. You said ${wrong.known}.` };
      if (gaps.length > GAPS) return { verdict: "wrong", rules, marks, proven, why: `Had no answer for ${gaps.map((m) => m.input).join(" or ")}.` };
      if (proven) return { verdict: "passed", rules, marks, proven, why: gaps[0] ? `Had no answer for ${gaps[0].input}.` : "" };
      return { verdict: "unproven", rules, marks, proven, why: gaps[0] ? `Had no answer for ${gaps[0].input}.` : "Right so far." };
    }
  }
  // Nothing fits two rows. Show what its likeliest place says for the row it gets wrong.
  const first = lessons.flatMap(findRules).sort((x, y) => weight(x) - weight(y)).find((r) => lessons.some((l) => mark([r], l).right));
  const marks = lessons.map((l) => mark(first ? [first] : [], l));
  const wrong = marks.find((m) => !m.right && m.answer !== null);
  return { verdict: "wrong", rules: [], marks, proven: 0, why: wrong ? `Said ${wrong.answer} for ${wrong.input}. You said ${wrong.known}.` : "Its replies don't contain your answers." };
}

/** "results.0.country", or 'the "Website" line in results.0.content' */
export const describeRule = (rule: Rule) => {
  const path = rule.path.join(".") || "the reply";
  return `${rule.label ? `the “${rule.label}” line in ${path}` : path}${rule.first ? ", up to the comma" : ""}`;
};
