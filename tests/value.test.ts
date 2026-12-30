import { describe, expect, it } from "vitest";
import { hostOf, kindOf, matches, mentions, tidy } from "../lib/value";

describe("matches", () => {
  it.each([
    ["https://www.notion.com/", "notion.com", true],
    ["notionpress.com", "notion.com", false],
    ["San Francisco", "san  francisco", true],
    ["São Paulo", "Sao Paulo", true],
    ["Indian", "India", false],
    ["93.6", "93.5", true],
    ["95", "93.5", false],
    ["2010", "2019", false],
    [2019, "2019", true],
    ["2019-06-12", "2019", false],
    [null, "x", false],
    [{}, "x", false],
  ])("%s against %s is %s", (got, known, want) => expect(matches(got, known)).toBe(want));
});

describe("mentions", () => {
  it("needs whole words", () => {
    expect(mentions("the southern Indian state of Karnataka", "India")).toBe(false);
    expect(mentions("Capital of Karnataka, India", "India")).toBe(true);
  });
  it("finds a website but not a lookalike", () => {
    expect(mentions("See https://www.linear.app/about.", "linear.app")).toBe(true);
    expect(mentions("our site is linear.app.", "linear.app")).toBe(true);
    expect(mentions("mylinear.app and linear.app.evil.io", "linear.app")).toBe(false);
  });
});

it("knows a country by its short names", () => {
  expect(matches("US", "United States")).toBe(true);
  expect(matches("USA", "United States")).toBe(true);
  expect(matches("UK", "United Kingdom")).toBe(true);
  expect(matches("UAE", "United Arab Emirates")).toBe(true);
  // Two letters can be a state: California, Delaware, Indiana.
  for (const [code, country] of [["CA", "Canada"], ["DE", "Germany"], ["IN", "India"]]) expect(matches(code, country!)).toBe(false);
  expect(matches("United States of America", "US")).toBe(true);
  expect(matches("CO", "Colorado")).toBe(false);
  expect(mentions("San Mateo, California, USA", "United States")).toBe(true);
  expect(mentions("Based in the U.S. since 2010", "United States")).toBe(true);
  expect(mentions("HEADQUARTERS IN KYOTO", "India")).toBe(false);
  expect(mentions("Tell us more", "United States")).toBe(false);
});

describe("kindOf and tidy", () => {
  it("keeps answers to the same kind of thing", () => {
    expect([kindOf("linear.app"), kindOf("₹93.5"), kindOf("Kyoto")]).toEqual(["website", "number", "text"]);
    expect(tidy("https://bolt.eu/en/", "website")).toBe("bolt.eu");
    expect(tidy("not a site", "website")).toBeNull();
    expect(tidy("93.51234", "number")).toBe("93.51");
    expect(tidy("x".repeat(200), "text")).toBeNull();
    expect(hostOf("St. Louis")).toBeNull();
  });
  it("does not take a shrug for an answer", () => {
    for (const v of ["Unknown", "N/A", "Not specified", "not found", "None", "null", "-", "Unknown."]) expect(tidy(v, "text"), v).toBeNull();
    expect(tidy("Noneville", "text")).toBe("Noneville");
  });
});
