import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { sources } from "../public/sources.mjs";

const now = Date.parse("2027-01-01T09:00:00Z"), ago = (minutes: number) => now - minutes * 60_000;
const RATE = { from: "USD", to: "INR", rate: 93.56, by: "Frankfurter", agrees: "CoinGecko", at: now };
const look = (message: string, known: any = {}) => sources(message, { rates: [RATE], literals: [49], now, ...known });
const price = (message: string, known: any = {}) => look(message, known).find((n: any) => n.money)!;

it("shows the sum behind a right price, in the same run and two minutes later", () => {
  expect(price("Hi Asha, it costs ₹4,584.44.")).toMatchObject({ kind: "sum", says: "49 × 93.56. Frankfurter said 93.56, just now. CoinGecko agrees.", text: "4,584.44" });
  expect(price("It costs ₹4,584.", { rates: [{ ...RATE, at: ago(2), agrees: undefined }] })).toMatchObject({ kind: "sum", says: "49 × 93.56. Frankfurter said 93.56, 2 minutes earlier." });
  expect(price("It costs 4584.44 INR").kind).toBe("sum");
});
it("finds the base in the message too", () => {
  expect(price("Your $49 ticket costs Rs 4,584.44", { literals: [] })).toMatchObject({ text: "49" });
  expect(look("Your $49 ticket costs Rs 4,584.44", { literals: [] })[1]).toMatchObject({ kind: "sum" });
});
it("sees that a decimal point moved, and says what it should be", () => {
  expect(price("Hi Asha, it costs ₹45.84.")).toMatchObject({ kind: "moved", says: "Not 49 × 93.56. That is ₹4,584.44. The decimal point moved." });
  expect(price("It costs ₹45,844.40").kind).toBe("moved");
});
it("never says that a service said what the agent wrote", () => {
  expect(price("It costs ₹4,100.00.", { literals: [49, 4100] })).toMatchObject({ kind: "agent", says: "Your agent wrote this. Merit saw no service say it." });
  expect(price("Your $49 ticket costs ₹4,100.00.", { literals: [49, 4100] }).money).toBe(true);
  expect(look("Your $49 ticket costs ₹4,100.00.", { literals: [49, 4100] })[1]).toMatchObject({ kind: "agent", says: "Your agent wrote this. Merit saw no service say it. 49 × 93.56 would be ₹4,584.44." });
  expect(price("It costs ₹4,100.00.")).toMatchObject({ kind: "none", says: "No source found." });
});
it("doesn't take the right number for the wrong money", () => {
  for (const message of ["It costs €4,584.44.", "It costs $4,584.44.", "It costs 4,584.44 JPY"]) expect([message, price(message).kind]).toEqual([message, "none"]);
  expect(look("Your code is 4584.44")[0]).toMatchObject({ kind: "none", money: false });
});
it("quotes where a number in a text comes from, so that a coincidence can be seen", () => {
  const facts = [{ by: "Firecrawl", path: "data.markdown", value: 7315, near: "a lake at 7315 metres", at: now }];
  expect(look("Booking 7315", { facts })[0]).toMatchObject({ kind: "service", says: "Firecrawl, in “a lake at 7315 metres”, just now." });
  expect(look("It is 28.4 °C", { facts: [{ by: "Open-Meteo", path: "current.temperature_2m", value: 28.4, at: now }] })[0]).toMatchObject({ kind: "service", says: "Open-Meteo, current.temperature_2m, just now. Short numbers match easily, so look twice." });
  expect(look("It is 28 °C", { facts: [{ by: "Open-Meteo", path: "current.temperature_2m", value: 28.4, at: now }] })[0]!.kind).toBe("service");
});
it("says nothing about years, phone numbers and small numbers that it doesn't know", () => {
  const kinds = look("On 1 January 2027, call +91 98765 43210. Bring 2 friends. It is 49.").map((n: any) => [n.text, n.kind]);
  expect(kinds).toEqual([["1", "none"], ["2027", "none"], ["91", "none"], ["98765", "none"], ["43210", "none"], ["2", "none"], ["49", "agent"]]);
});
it("names the stand-in when the first service was wrong", () => {
  const rates = [{ from: "USD", to: "INR", rate: 93.6021, by: "CoinGecko", why: "Frankfurter said 0.9356, which can't be right", at: now }];
  expect(price("It costs ₹4,586.50.", { rates }).says).toBe("49 × 93.6021. CoinGecko said 93.6021, just now. Frankfurter said 0.9356, which can't be right.");
});
it("knows the rate itself, and doesn't call it a moved price", () => {
  expect(price("One dollar is ₹93.56", { literals: [1, 100] })).toMatchObject({ kind: "service", says: "Frankfurter said 93.56, just now. CoinGecko agrees." });
});
it("forgets what is older than 30 minutes", () => {
  expect(price("It costs ₹4,584.44.", { rates: [{ ...RATE, at: ago(31) }] }).kind).toBe("none");
  expect(look("Booking 7315", { facts: [{ by: "X", path: "a", value: 7315, at: ago(31) }] })[0]!.kind).toBe("none");
});
it("says where in the message each number is", () => {
  const message = "A ₹4,584.44, B 7";
  for (const n of look(message)) expect(message.slice(...(n.at as [number, number]))).toBe(n.text);
});
it("is the same in the one file that people download", () => {
  const cut = (path: string) => /\/\*sources\*\/([\s\S]*?)\/\*sources\*\//.exec(readFileSync(path, "utf8"))![1]!.replace(/\r/g, "");
  expect(cut("public/merit.mjs")).toBe(cut("public/sources.mjs"));
});
it("still names the service when the agent typed its number in a later run", () => {
  expect(look("Booking 7315", { literals: [7315], facts: [{ by: "Notion", path: "booking", value: 7315, at: ago(3) }] })[0]).toMatchObject({ kind: "service", says: "Notion, booking, 3 minutes earlier." });
});
it("lets only the amount that the message names count, whatever else is in the code", () => {
  expect(look("your $49 ticket costs ₹45.84", { literals: [0.49, 49, 7] })[1]).toMatchObject({ kind: "moved", says: "Not 49 × 93.56. That is ₹4,584.44. The decimal point moved." });
  expect(look("your $49 ticket costs ₹4,584.44", { literals: [0.49, 490] })[1]).toMatchObject({ kind: "sum", says: expect.stringMatching(/^49 × 93\.56/) });
  // Two amounts in dollars: each may be the one.
  expect(look("$49 and $20 make ₹1,871.20", { literals: [] })[2]).toMatchObject({ kind: "sum", says: expect.stringMatching(/^20 × 93\.56/) });
});
it("doesn't make up a tiny amount from the code to explain a price", () => {
  expect(price("It costs ₹45.84", { literals: [0.49, 49] }).kind).toBe("moved");
});
it("says it when the second service disagreed, or when nobody else was asked", () => {
  expect(price("It costs ₹4,584.44.", { rates: [{ ...RATE, agrees: undefined, but: "CoinGecko said 0.9356, which can't be right" }] }).says).toBe("49 × 93.56. Frankfurter said 93.56, just now. CoinGecko said 0.9356, which can't be right.");
  expect(price("It costs ₹4,584.44.", { rates: [{ ...RATE, agrees: undefined, alone: true }] }).says).toBe("49 × 93.56. Frankfurter said 93.56, just now. Nobody else was asked.");
});
it("doesn't explain a price with a currency that the message doesn't name", () => {
  const rates = [RATE, { from: "EUR", to: "INR", rate: 101.87, by: "Frankfurter", at: now }];
  expect(look("Your $49 ticket costs ₹45.84.", { rates, literals: [0.45, 49] })[1]).toMatchObject({ kind: "moved", says: "Not 49 × 93.56. That is ₹4,584.44. The decimal point moved." });
});
it("calls a rate a rate, not one times itself", () => {
  expect(look("1 USD = ₹93.56, so $49 is ₹4,584.44", { literals: [1, 49] }).map((n: any) => n.says)).toEqual([expect.any(String), "Frankfurter said 93.56, just now. CoinGecko agrees.", expect.any(String), "49 × 93.56. Frankfurter said 93.56, just now. CoinGecko agrees."]);
});
it("doesn't back a euro price with a dollar rate", () => {
  expect(look("Your €49 ticket costs ₹4,584.44.", { literals: [49] })[1]).toMatchObject({ kind: "none", says: "No source found." });
});
