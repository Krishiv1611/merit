// Records the stage's lines once, from both speech services. Paid: one call at a time, stops at the first failure.
// Usage: node --env-file=.env.local scripts/voices.mjs      (keeps what is already there)
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { viaProduck } from "../public/understudy.mjs";
const ask = viaProduck({ key: process.env.PRODUCK_API_KEY });
const CITIES = ["Mumbai", "Tokyo", "Nairobi", "Paris", "São Paulo"];
// The price isn't in the line, because it will have changed by the time someone listens.
const line = (city) => `Good evening, ${city}. The show goes on.`;
const SERVICES = {
  // Answers with a link that stops working after an hour, so the sound is saved here.
  elevenlabs: async (text) => Buffer.from(await (await fetch((await ask({ route_id: "elevenlabs:post:/v1/text-to-speech/{voice_id}", path_params: { voice_id: "JBFqnCBsd6RMkjVDRZzb" }, body: { text, model_id: "eleven_multilingual_v2" } })).file.s3url)).arrayBuffer()),
  // Answers with the sound itself, as base64.
  deepgram: async (text) => Buffer.from((await ask({ route_id: "deepgram:post:/v1/speak", body: { text } })).audio, "base64"),
};
mkdirSync("public/voices", { recursive: true });
for (const city of CITIES) for (const [name, say] of Object.entries(SERVICES)) {
  const file = `public/voices/${city.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/ /g, "-")}-${name}.mp3`;
  if (existsSync(file)) continue;
  const sound = await say(line(city));
  if (sound.length < 2000) throw new Error(`${name} sent ${sound.length} bytes`);
  writeFileSync(file, sound);
  console.log(file, sound.length);
}
