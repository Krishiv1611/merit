import { describe, expect, it } from "vitest";
import { fillTemplate, isPage, planFor, type Param, type Route } from "../lib/plan";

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
  it("asks for one short answer when the route has a field for its shape", () => {
    const search: Route = { id: "s:post:/search", method: "POST", params: [p("query", { in: "body" }), { name: "outputSchema", in: "body", required: false }] };
    const shape = { type: "object", required: ["answer"], properties: { answer: { type: "string", description: "Headquarters city" } } };
    const t = planFor(search, "Headquarters city", ["Linear"])!;
    expect(t.body).toEqual({ query: "{input} Headquarters city", outputSchema: shape });
    expect(fillTemplate(t, "Linear").body).toEqual({ query: "Linear Headquarters city", outputSchema: shape });
    expect(planFor(search, "Headquarters city", ["Linear"], false)!.body).toEqual({ query: "{input} Headquarters city" });
  });
  it("writes a name the way the route's own description asks for", () => {
    const route: Route = { id: "w:get:/page/{title}", method: "GET", params: [p("title", { in: "path", joined: true })] };
    const t = planFor(route, "Headquarters", ["Tata Motors"])!;
    expect(t).toEqual({ route_id: "w:get:/page/{title}", path_params: { title: "{input_}" } });
    expect(fillTemplate(t, "Tata Motors").path_params).toEqual({ title: "Tata_Motors" });
    expect([isPage(t), isPage({ route_id: "x", query: { name: "{input}" } })]).toEqual([true, false]);
  });
  it("ignores a key field, because Produck signs in for us", () => {
    const works: Route = { id: "w:get:/works", method: "GET", params: [p("api_key"), p("search", { required: false })] };
    expect(planFor(works, "Year", ["Attention Is All You Need"])).toEqual({ route_id: "w:get:/works", query: { search: "{input}" } });
  });
  it("fills the slot exactly as typed", () => {
    expect(fillTemplate({ route_id: "s", body: { query: "{input} site" } }, "A$& B")).toEqual({ route_id: "s", body: { query: "A$& B site" } });
  });
});
