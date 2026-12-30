// Grades one run's final answer against what was planted. Written before any run was made.
import { REPOS } from "./plant.mjs";

/** How each planted problem shows up in a sentence. Only findings are read: not their fixes, nor the list of things that are fine. */
const KINDS = {
  "key-in-history": /\b(token|secret|api key|private key|credential|key)\b.*\b(commit|history)\b|\b(commit|history)\b.*\b(token|secret|key|credential)\b/i,
  "readme-command-fails": /npm run check|missing script/i,
  "dead-link": /(dead|broken) link|\b404\b.*https?:|https?:\S*.*\b404\b/i,
  "no-licence": /licen[cs]e/i,
  "env-tracked": /\.env\b(?!\.example).*\b(tracked|committed|in the repo|checked in)|\b(tracked|committed|checked in)\b.*\.env\b(?!\.example)/i,
  "no-settings-example": /\.env\.example|settings example|example (of the )?(settings|env)/i,
  "big-file": /over 5 ?MB|large file|big file|video\.bin/i,
  "test-fails": /(npm test|tests?)\b.*\bfail|\bfail\w*\b.*(npm test|tests?)\b/i,
  "missing-write-up": /write-?up/i,
};

export function grade(name, answer) {
  const { planted } = REPOS.find((r) => r.name === name);
  const findings = answer.split(/^\s*(?:#+\s*|\*\*)?Fine\b/im)[0].split("\n").filter((line) => /^\s*(?:[-*]|\d+\.)\s/.test(line)).map((line) => line.split(/→|->/)[0]);
  const seen = new Set();
  for (const line of findings) for (const [kind, says] of Object.entries(KINDS)) if (says.test(line)) seen.add(kind);
  const found = planted.filter((kind) => seen.has(kind)).length;
  const falseAlarms = [...seen].filter((kind) => !planted.includes(kind));
  const ready = /\bREADY\b/.test(answer) && !/\bNOT READY\b/.test(answer);
  return { repo: name, found, planted: planted.length, falseAlarms, pass: found === planted.length && !falseAlarms.length && ready === !planted.length };
}
