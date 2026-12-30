import { expect, it } from "vitest";
import { onTopic } from "../lib/reply";

const page = (title: string, url = "https://x.test") => ({ output: { content: { answer: "Pune, India" } }, results: [{ title, url }] });

it("knows whether any page names the thing asked about", () => {
  expect(onTopic(page("zyvor"), "Zyqvorn Labs")).toBe(false);
  expect(onTopic({ query: "Zyqvorn Labs", output: { content: { answer: "Zyqvorn Labs" } } }, "Zyqvorn Labs")).toBe(false);
  expect(onTopic(page("Freshworks Inc. | LinkedIn"), "Freshworks")).toBe(true);
  expect(onTopic(page("KPMG India - Wikipedia"), "KPMG India Pvt Ltd")).toBe(true);
  expect(onTopic(page("Pricing", "https://linear.app/pricing"), "linear.app")).toBe(true);
  expect(onTopic(page("Nestle Global"), "Nestlé")).toBe(true);
  expect(onTopic(page("東京都 - Wikipedia"), "東京")).toBe(true);
});
it("lets the parts of a fuller place name sit apart, but wants all of them", () => {
  expect(onTopic(page("San Mateo is a city in San Mateo County, California"), "San Mateo, California")).toBe(true);
  expect(onTopic(page("San Mateo is a town in Rizal"), "San Mateo, California")).toBe(false);
});
