import { describe, expect, it } from "vitest";
import { examine, read } from "../lib/learn";

const card = (site: string, city: string) => ({ query: "x", results: [{ url: "https://tavily.com/knowledge/1", content: `# Co\nWebsite: www.${site}\nHeadquarters: ${city}, State, Country\nFounded: 2019` }, { url: `https://${site}` }] });
const place = (country: string, second: string) => ({ results: [{ name: "x", country }, { name: "y", country: second }] });
const row = (input: string, known: string, body: unknown) => ({ input, known, body });

describe("examine", () => {
  it("learns a plain field and proves it on a row it did not learn from", () => {
    const exam = examine([row("Jaipur", "India", place("India", "India")), row("Osaka", "Japan", place("Japan", "Japan")), row("Lyon", "France", place("France", "United States"))]);
    expect(exam).toMatchObject({ verdict: "passed", proven: 3, rules: [{ path: ["results", "0", "country"] }] });
  });
  it("learns a labelled line, with or without the part after the comma", () => {
    const a = card("zerodha.com", "Bangalore");
    const b = card("postman.com", "San Francisco");
    const site = examine([row("Zerodha", "zerodha.com", a), row("Postman", "postman.com", b)]);
    expect(read(site.rules, card("linear.app", "x"), "Linear")).toMatchObject({ value: "www.linear.app", context: "Website: www.linear.app" });
    const city = examine([row("Zerodha", "Bangalore", a), row("Postman", "San Francisco", b)]);
    expect(read(city.rules, card("x.com", "Kyoto"), "N")?.value).toBe("Kyoto");
  });
  it("throws out a service that gets a later row wrong, and says what it said", () => {
    const reg = (city: string) => ({ data: [{ address: { city } }] });
    const exam = examine([row("Zerodha", "Bangalore", reg("BANGALORE")), row("Canva", "Sydney", reg("SYDNEY")), row("Postman", "San Francisco", reg("DOVER"))]);
    expect(exam).toMatchObject({ verdict: "wrong", why: "Said DOVER for Postman. You said San Francisco." });
  });
  it("ignores luck further down a list, and its own question repeated back", () => {
    const list = (hit: string) => ({ query: hit, data: [{ v: "other" }, { v: hit }] });
    expect(examine([row("a", "Red", list("Red")), row("b", "Blue", list("Blue"))]).verdict).toBe("wrong");
  });
  it("follows keys named after the thing looked up", () => {
    const coin = (id: string, inr: number) => ({ [id]: { inr } });
    const exam = examine([row("btc", "100", coin("BTC", 100)), row("eth", "50", coin("ETH", 50)), row("sol", "9", coin("SOL", 9))]);
    expect(exam.verdict).toBe("passed");
  });
  it("uses two places in order when a service answers in one of two", () => {
    const link = { results: [{ url: "https://notion.com", content: "Notion is a tool" }] };
    const exam = examine([row("Zerodha", "zerodha.com", card("zerodha.com", "B")), row("Notion", "notion.com", link)]);
    expect(read(exam.rules, link, "Notion")?.value).toBe("https://notion.com");
    expect(read(exam.rules, card("linear.app", "x"), "Linear")?.value).toBe("www.linear.app");
  });
  it("allows one row without an answer, but still needs a row that proves it", () => {
    const none = { results: [{ content: "Nintendo is in Kyoto somewhere" }, { content: "Headquarters: Redmond, Washington" }] };
    const three = [row("Spotify", "Stockholm", card("a.com", "Stockholm")), row("Nintendo", "Kyoto", none), row("Canva", "Sydney", card("b.com", "Sydney"))];
    expect(examine(three)).toMatchObject({ verdict: "unproven", why: "Had no answer for Nintendo." });
    expect(examine([...three, row("Postman", "San Francisco", card("c.com", "San Francisco"))])).toMatchObject({ verdict: "passed", proven: 3 });
    expect(examine([...three, row("Postman", "San Francisco", card("c.com", "Dover"))]).verdict).toBe("wrong");
    expect(examine([...three, row("Bolt", "Tallinn", none)]).verdict).toBe("wrong");
  });
  it("does not choose a rule by peeking at the rows that score it", () => {
    const two = (x: string, y: string) => ({ a: x, b: y });
    // Both fields fit the first two rows. The simplest is fixed, then fails the third, even though the other would pass.
    expect(examine([row("1", "Red", two("Red", "Red")), row("2", "Blue", two("Blue", "Blue")), row("3", "Green", two("Pink", "Green"))]).verdict).toBe("wrong");
  });
  const said = (answer: string) => ({ output: { content: { answer } } });
  const lesson = (input: string, known: string, answer = known) => row(input, known, said(answer));
  it("keeps answers in the form the user writes them", () => {
    const short = examine([lesson("Spotify", "Stockholm"), lesson("Canva", "Sydney"), lesson("Nintendo", "Kyoto")]);
    expect(read(short.rules, said("San Mateo, California"), "Freshworks")).toMatchObject({ value: "San Mateo", context: "San Mateo, California" });
    const long = examine([lesson("A", "Bengaluru, India"), lesson("B", "Kyoto, Japan"), lesson("C", "Lyon, France")]);
    expect(read(long.rules, said("Quito, Ecuador"), "D")?.value).toBe("Quito, Ecuador");
    const number = examine([lesson("A", "93500", "93,500"), lesson("B", "12000", "12,000"), lesson("C", "4100", "4,100")]);
    expect(read(number.rules, said("7,250"), "D")?.value).toBe("7,250");
  });
  it("counts a shrug as no answer, not as a wrong one", () => {
    const exam = examine([lesson("Spotify", "Stockholm"), lesson("Canva", "Sydney"), lesson("Postman", "San Francisco"), lesson("Nintendo", "Kyoto", "Unknown")]);
    expect(exam).toMatchObject({ verdict: "passed", why: "Had no answer for Nintendo." });
  });
  it("learns from the place that spells the answer the user's way, not from a country code", () => {
    const both = (code: string, country: string) => ({ results: [{ country_code: code, country }] });
    const exam = examine([row("Jaipur", "India", both("IN", "India")), row("Osaka", "Japan", both("JP", "Japan")), row("Austin", "United States", both("US", "USA"))]);
    expect(exam).toMatchObject({ verdict: "passed", rules: [{ path: ["results", "0", "country"] }] });
  });
});

describe("rules and checks", () => {
  const fact = (input: string, known: string, said: string) => ({ input, known, body: { facts: { F: said } } });
  it("reads the year out of a date", () => {
    const exam = examine([fact("A", "2006", "23 April 2006; 20 years ago (2006-04-23)"), fact("B", "2013", "1 January 2013"), fact("C", "1997", "1997; 29 years ago")]);
    expect(exam.verdict).toBe("passed");
    expect(read(exam.rules, { facts: { F: "2 July 1981; 45 years ago in Pune" } }, "D")?.value).toBe("1981");
  });
  it("never takes the question itself for the answer", () => {
    const exam = examine([fact("USD", "United States Dollar", "United States dollar"), fact("EUR", "Euro", "Euro"), fact("JPY", "Japanese Yen", "Japanese yen")]);
    expect(read(exam.rules, { facts: { F: "INR" } }, "INR")).toBeNull();
    const same = examine([fact("Rome", "Rome", "Rome"), fact("Oslo", "Oslo", "Oslo"), fact("Lima", "Lima", "Lima")]);
    expect(read(same.rules, { facts: { F: "Quito" } }, "Quito")?.value).toBe("Quito");
  });
  it("takes a street for no answer when the user's own answers have no digits", () => {
    const exam = examine([fact("A", "Stockholm", "Stockholm, Sweden"), fact("B", "Sydney", "Sydney, Australia"), fact("C", "Ottawa", "Ottawa, Ontario, Canada")]);
    expect(read(exam.rules, { facts: { F: "11–1 Kamitoba Hokodatecho, Kyoto, Japan" } }, "Nintendo")).toBeNull();
  });
  it("checks each known row with a rule that never saw it", () => {
    expect(examine([fact("A", "Stockholm", "Stockholm, Sweden"), fact("B", "Sydney", "Sydney, Australia"), fact("C", "Ottawa", "Ottawa, Canada")]).checks.map((c) => c.right)).toEqual([true, true, true]);
    // A and B have the same answer, so they can't teach a rule for C.
    expect(examine([fact("A", "India", "India"), fact("B", "India", "India"), fact("C", "Japan", "Japan")]).checks.map((c) => c.input)).toEqual(["A", "B"]);
    // The same thing twice can't teach itself.
    expect(examine([fact("A", "Rome", "Rome"), fact("A", "Rome", "Rome"), fact("B", "Oslo", "Oslo")]).verdict).not.toBe("passed");
    // The digits in C must not shape the rule that C is checked with.
    expect(examine([fact("A", "Alpha", "Alpha"), fact("B", "Beta", "Beta"), fact("C", "Area 51", "Area 51")]).checks.find((c) => c.input === "C")).toMatchObject({ answer: null, right: false });
  });
  it("fails a service on any wrong check, even in a fourth row", () => {
    expect(examine([fact("A", "Rome", "Rome"), fact("B", "Oslo", "Oslo"), fact("C", "Lima", "Lima"), fact("D", "Cairo", "Giza")])).toMatchObject({ verdict: "wrong", why: "Said Giza for D. You said Cairo." });
  });
});
