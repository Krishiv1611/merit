import { expect, it } from "vitest";
import { askPlace, learnPlace, pageOf, samePlaceName, severalMeanings, tail } from "../lib/evidence";

const row = (input: string, known: string, description: string, extract = "") => ({ input, known, body: { title: input, description, extract } });
const cities = [row("Jaipur", "India", "Capital of Rajasthan, India"), row("Osaka", "Japan", "Designated city in Kansai, Japan"), row("Lyon", "France", "City in France")];

it("learns where a source states the answer, from the rows the user knows", () => {
  const place = learnPlace(cities, "Country")!;
  expect(place.path).toEqual(["description"]);
  expect(askPlace(place, { description: "Metropolis in Kerala, India" }, "Japan")).toMatchObject({ says: "other", answer: "India" });
  expect(askPlace(place, { description: "Capital city of Western Australia" }, "Australia")).toMatchObject({ says: "same" });
  expect(askPlace(place, { extract: "Kenya is lovely." }, "Kenya")).toBeNull();
});
it("learns nothing from a source that only sometimes says it, or from too few rows", () => {
  expect(learnPlace([...cities.slice(0, 2), row("Lyon", "France", "City on the Rhône", "Lyon is in France.")], "Country")).toBeNull();
  expect(learnPlace(cities.slice(0, 2), "Country")).toBeNull();
  expect(learnPlace([cities[0]!, cities[0]!, cities[0]!], "Country")).toBeNull();
});
it("learns nothing from news about the thing, even in the same spot each time", () => {
  const shops = [["Spotify", "Stockholm"], ["Canva", "Sydney"], ["Shopify", "Ottawa"]].map(([c, k]) => ({ input: c!, known: k!, body: { results: [{ content: `${c} opened a shop in ${k}` }] } }));
  expect(learnPlace(shops, "Headquarters city")).toBeNull();
});
it("accepts a field that is named after the column", () => {
  const records = [["Spotify", "Stockholm"], ["Shopify", "Ottawa"], ["Airbnb", "San Francisco"]].map(([c, k]) => ({ input: c!, known: k!, body: { data: [{ entity: { headquartersAddress: { town: k } } }, {}] } }));
  expect(learnPlace(records, "Headquarters city")?.path).toEqual(["data", "0", "entity", "headquartersAddress", "town"]);
  const zones = [["Jaipur", "Asia/Kolkata"], ["Osaka", "Asia/Tokyo"], ["Lyon", "Europe/Paris"]].map(([c, k]) => ({ input: c!, known: k!, body: { timezone: k } }));
  expect(learnPlace(zones, "Time zone")?.path).toEqual(["timezone"]);
});
it("never learns from the address of a page or a picture", () => {
  expect(learnPlace([["A", "Rome"], ["B", "Oslo"], ["C", "Lima"]].map(([input, known]) => ({ input: input!, known: known!, body: { image: `https://x.org/a_in_${known}` } })), "Headquarters city")).toBeNull();
});
it("knows Western Australia is Australia, but Equatorial Guinea is not Guinea", () => {
  expect(samePlaceName("Western Australia", "Australia")).toBe(true);
  expect(samePlaceName("Western Finland", "Finland")).toBe(true);
  expect(samePlaceName("the U.S.", "United States")).toBe(true);
  for (const [answer, value] of [["Equatorial Guinea", "Guinea"], ["Papua New Guinea", "Guinea"], ["South Sudan", "Sudan"], ["Northern Ireland", "Ireland"], ["West London", "London"]]) expect(samePlaceName(answer!, value!), answer).toBe(false);
});
it("reads what a short text ends with", () => {
  expect(["Metropolis in Kerala, India", "City in France", "Capital and largest city of Kenya", "Kyoto"].map(tail)).toEqual(["India", "France", "Kenya", "Kyoto"]);
});
it("knows a page that lists meanings", () => {
  expect(severalMeanings({ type: "disambiguation", description: "Topics referred to by the same term" })).toBe(true);
  expect(severalMeanings({ extract: "Mercury may refer to:" })).toBe(true);
  expect(severalMeanings({ description: "City in France" })).toBe(false);
});
it("finds the page a value came from", () => {
  expect(pageOf({ results: [{ url: "https://www.x.org/a/?q=1", content: "Pune" }] }, ["results", "0", "content"])).toBe("x.org/a");
  expect(pageOf({ country: "India" }, ["country"])).toBeUndefined();
});
