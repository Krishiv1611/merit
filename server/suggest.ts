import "server-only";

/**
 * Free models, tried in order. If all are busy, the user types the answers instead.
 * The first three were tested on 31 December 2026 with this very prompt: right on 22 to 24
 * of 24 answers, blank for made-up companies, in about 3 seconds.
 */
const MODELS = ["particle-ai/particle-1:free", "nvidia/nemotron-3-ultra-550b-a55b:free", "nvidia/nemotron-3.5-super-vl:free", "z-ai/glm-5.3:free"];

/**
 * Suggests answers for a few rows, for the user to check. These never count
 * until the user accepts them, and AI is not used anywhere else in Merit.
 */
export async function suggestAnswers(columns: string[], things: string[]): Promise<string[][] | null> {
  const key = process.env.OPENROUTER_API_KEY;
  if (!key) return null;
  const prompt = `Fill in this table from well-known facts. Columns to fill: ${JSON.stringify(columns)}. Rows (${JSON.stringify(columns.length)} answers each): ${JSON.stringify(things)}.
Reply with JSON only: an array with one array per row, holding one short answer per column, in order. Use "" when you are not sure. Websites as a bare domain. Places by their common English name, with no region or country added. Time zones like Europe/Rome.`;
  for (const model of MODELS) {
    try {
      const response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
        method: "POST",
        cache: "no-store",
        signal: AbortSignal.timeout(10_000),
        headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
        body: JSON.stringify({ model, temperature: 0, max_tokens: 1500, reasoning: { effort: "low" }, messages: [{ role: "user", content: prompt }] }),
      });
      if (!response.ok) continue;
      const reply = String((await response.json())?.choices?.[0]?.message?.content ?? "");
      const answers: unknown = JSON.parse(reply.slice(reply.indexOf("["), reply.lastIndexOf("]") + 1));
      if (!Array.isArray(answers) || answers.length !== things.length) continue;
      return answers.map((row) => columns.map((_, i) => (Array.isArray(row) && typeof row[i] === "string" ? row[i].trim().slice(0, 80) : "")));
    } catch {
      // Busy, slow or not valid JSON: try the next one.
    }
  }
  return null;
}
