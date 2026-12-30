import { describe, expect, it } from "vitest";
import { fillTemplate, planFor, type Param } from "../lib/plan";

const p = (name: string, more: Partial<Param> = {}): Param => ({ name, in: "query", required: true, type: "string", ...more });
const get = (...params: Param[]) => ({ id: "made-up:get:/x", method: "GET", params });

describe("planFor", () => {
  it("puts the name in a lookup and a question in a posted search", () => {
    expect(planFor(get(p("name", { example: "Berlin" }), p("count", { required: false, type: "integer" })), "Country", ["Lyon"])).toEqual({ route_id: "made-up:get:/x", query: { name: "{input}" } });
    expect(planFor({ id: "s", method: "POST", params: [p("query", { in: "body" })] }, "Official website", ["Linear"])).toEqual({ route_id: "s", body: { query: "{input} Official website" } });
  });
  it("never puts a company name in a stock symbol field, or anything in a record ID", () => {
    expect(planFor(get(p("symbol")), "Price", ["Linear"])).toBeNull();
    expect(planFor(get(p("symbol")), "Price", ["AAPL", "MSFT"])).not.toBeNull();
    expect(planFor(get(p("id", { in: "path" })), "Website", ["Linear"])).toBeNull();
  });
  it("takes a second currency from the column's name, in the case the service uses", () => {
    expect(planFor(get(p("base", { in: "path", example: "EUR" }), p("quote", { in: "path", example: "USD" })), "Value in INR", ["USD", "GBP"])?.path_params).toEqual({ base: "{input}", quote: "INR" });
    expect(planFor(get(p("base"), p("quote")), "Value", ["USD"])).toBeNull();
  });
  it("skips a service that needs something Merit can't supply", () => {
    expect(planFor(get(p("name"), p("api_version")), "Country", ["Lyon"])).toBeNull();
  });
  it("skips settings with fixed choices", () => {
    expect(planFor(get(p("name", { choices: true })), "Country", ["Lyon"])).toBeNull();
  });
  it("fills the slot exactly as typed", () => {
    expect(fillTemplate({ route_id: "s", body: { query: "{input} site" } }, "A$& B")).toEqual({ route_id: "s", body: { query: "A$& B site" } });
  });
});
