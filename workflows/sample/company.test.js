import assert from "node:assert";
import test from "node:test";
import { headquartersOf } from "./company.js";

for (const [company, city] of [["Shopify", "Ottawa"], ["Infosys", "Bengaluru"], ["Duolingo", "Pittsburgh"]]) {
  test(`${company} is based in ${city}`, async () => assert.equal(await headquartersOf(company), city));
}
