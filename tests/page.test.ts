import { expect, it } from "vitest";
import { readPage } from "../lib/page";

const row = (k: string, v: string) => `<tr><th scope="row">${k}</th><td class="x">${v}</td></tr>`;
const page = (rows: string, body = "") => `<html><head><title>Freshworks</title></head><body><table class="infobox"><tr><th colspan="2">Freshworks Inc.</th></tr><tr><td><img alt="Logo"></td></tr>${rows}</table>${body}</body></html>`;
it("turns table rows into facts", () => {
  const html = page(row("Headquarters", '<a href="./San_Mateo">San Mateo, California</a>, United States<sup>[1]</sup>') + row("Founders", "<ul><li>Girish</li><li>Shan</li></ul>") + row("Website", '<a href="https://freshworks.com">freshworks.com</a>'), "<p>Freshworks Inc. is a cloud-based software company, founded in 2010 in Chennai, India.</p>");
  expect(readPage(html)).toEqual({ title: "Freshworks", facts: { Headquarters: "San Mateo, California, United States", Founders: "Girish, Shan", Website: "freshworks.com" }, text: ["Freshworks Inc. is a cloud-based software company, founded in 2010 in Chennai, India."] });
});
it("copes with entities, hidden text, a table in a table and a repeated label", () => {
  const html = page(row("Area&#160;served", 'Asia &amp; Africa<span style="display:none">123</span>') + row("Website", "canva.com") + row("Website", "canva.dev") + row("Offices", "<table><tr><th>City</th><td>Pune</td></tr></table>"));
  expect(readPage(html)!.facts).toMatchObject({ "Area served": "Asia & Africa", Website: "canva.com" });
});
it("reads nothing from a page that lists meanings, or from an error page", () => {
  expect(readPage("<title>Delta</title><p>Delta most commonly refers to:</p><p>Delta may also refer to: <ul><li>Delta Air Lines</li></ul></p>")).toBeNull();
  expect(readPage("<html><title>502 Bad Gateway</title></html>")).toBeNull();
  expect(readPage("plain words")).toBeNull();
});
