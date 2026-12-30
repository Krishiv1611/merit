import { describe, expect, it } from "vitest";
import { checkTable, parseCells, tableFromCells, toCsv, toTsv } from "../lib/table";

describe("pasting", () => {
  it("reads tabs, and commas with quotes", () => {
    expect(parseCells("City\tCountry\r\nLyon\tFrance\r\n\r\n")).toEqual([["City", "Country"], ["Lyon", "France"]]);
    expect(parseCells('Name,Note\n"Smith, J","said ""hi"""')).toEqual([["Name", "Note"], ["Smith, J", 'said "hi"']]);
  });
  it("makes a table with at least one column to fill", () => {
    expect(tableFromCells([["City"], ["Lyon"]])).toMatchObject({ columns: [{ name: "City" }, { name: "" }], rows: [["Lyon", ""]] });
  });
});
it("cannot smuggle a formula into a spreadsheet", () => {
  expect(toCsv([["=HYPERLINK(1)", "-5", "+1"]])).toBe('"\'=HYPERLINK(1)","-5","\'+1"');
  expect(toTsv([["a\tb", "@x"]])).toBe("a b\t'@x");
});
it("checks tables from outside", () => {
  expect(checkTable(null)).toBe("That is not a table.");
  expect(checkTable({ columns: [{ name: "A" }, { name: "" }], rows: [["x"]] })).toBe("Give every column a name.");
  expect(checkTable({ columns: [{ name: "A" }, { name: "B", from: 7 }], rows: [["x", 5]] })).toEqual({ columns: [{ name: "A", from: 0 }, { name: "B", from: 0 }], rows: [["x", ""]] });
});
