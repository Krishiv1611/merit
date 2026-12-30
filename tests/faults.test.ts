import { expect, it } from "vitest";
import { fillTable } from "../lib/fill";
import { understand, type Raw, type Reply } from "../lib/reply";
import type { Table } from "../lib/table";
import type { Ask, Ports } from "../lib/types";
import { matches } from "../lib/value";

/** Facts as free services gave them on 31 December 2026, in the shape they arrive in. */
const CITY: Record<string, [string, string, string]> = {
  Jaipur: ["India", "Asia/Kolkata", "Capital of Rajasthan, India"], Osaka: ["Japan", "Asia/Tokyo", "Designated city in Kansai, Japan"], Lyon: ["France", "Europe/Paris", "City in France"],
  Nairobi: ["Kenya", "Africa/Nairobi", "Capital and largest city of Kenya"], Quito: ["Ecuador", "America/Guayaquil", "Capital city of Ecuador"], Perth: ["Australia", "Australia/Perth", "Capital city of Western Australia"], Bergen: ["Norway", "Europe/Oslo", "City and municipality in Vestland, Norway"],
  Kochi: ["Japan", "Asia/Tokyo", "Metropolis in Kerala, India"],
};
const FIRM: Record<string, [string, string]> = {
  Spotify: ["Stockholm, Sweden", "spotify.com"], Canva: ["Sydney, Australia", "canva.com"], Infosys: ["Bengaluru, Karnataka, India", "infosys.com"],
  Zerodha: ["Bengaluru, Karnataka, India", "zerodha.com"], Safaricom: ["Nairobi, Kenya", "www.safaricom.co.ke"], Freshworks: ["San Mateo, California, United States", "freshworks.com"], Shopify: ["Ottawa, Ontario, Canada", "shopify.com"], Duolingo: ["Pittsburgh, Pennsylvania, U.S.", "duolingo.com"],
};
const TRUE: Record<string, string> = { Kochi: "India", ...Object.fromEntries(Object.entries(CITY).filter(([c]) => c !== "Kochi").map(([c, v]) => [c, v[0]])) };
const ok = (body: unknown): Raw => ({ status: 200, body });
const world: Record<string, (name: string) => Raw> = {
  geo: (c) => (CITY[c] ? ok({ results: [{ name: c, country: CITY[c][0], timezone: CITY[c][1] }] }) : ok({})),
  brief: (c) => (CITY[c] ? ok({ title: c, description: CITY[c][2] }) : ok({})),
  pages: (c) => (FIRM[c] ? ok({ title: c, facts: { Headquarters: FIRM[c][0], Website: FIRM[c][1] }, text: [] }) : ok({})),
};
const asks = (id: string): Ask => ({ service: id, name: id, paid: false, sig: "", template: { route_id: id, query: { q: "{input}" } } });
const ports = (broken: (id: string, name: string, raw: Raw) => Raw | Error): Ports => ({
  find: async (job) => (job.purpose === "confirm" ? ["brief"] : job.from === "City" ? ["geo"] : ["pages"]).map((id) => ({ id, name: id, asks: [asks(id)] })),
  ask: async (ask, name): Promise<Reply> => { const raw = broken(ask.service, name, world[ask.service]!(name)); if (raw instanceof Error) throw raw; return understand(raw, 1); },
});
const cities: Table = { columns: ["City", "Country", "Time zone"].map((name) => ({ name, from: 0 })), rows: Object.keys(CITY).map((c, n) => (n < 3 ? [c, CITY[c]![0], CITY[c]![1]] : [c, "", ""])) };
const firms: Table = { columns: ["Company", "Headquarters city", "Official website"].map((name) => ({ name, from: 0 })), rows: Object.keys(FIRM).map((c, n) => (n < 3 ? [c, FIRM[c]![0].split(",")[0]!, FIRM[c]![1]] : [c, "", ""])) };
const run = (table: Table, broken: Parameters<typeof ports>[0]) => fillTable(table, ports(broken), { retryWaitMs: 0, deadlineMs: 4000 });

const FAULTS: Record<string, (id: string, raw: Raw) => Raw | Error> = {
  lost: () => new Error("no reply"),
  "rate limited": () => ({ status: 429 }),
  missing: () => ({ status: 404 }),
  "server error": () => ({ status: 500 }),
  empty: () => ok({}),
  "cut off": (_, raw) => ({ ...raw, body: JSON.stringify(raw.body).slice(0, 40), body_truncated: true }),
  "an error page": () => ok({ title: "Service unavailable", facts: {}, text: ["We are sorry. The service in your country is not available."] }),
  "about something else": (id) => world[id]!(id === "pages" ? "Zerodha" : "Osaka"),
};

it("confirms right answers when all is well, and doubts the one that is wrong", async () => {
  const { cells } = await run(cities, (_, __, raw) => raw);
  const country = Object.fromEntries(cities.rows.map(([city], r) => [city, cells[r]![1]]));
  for (const city of ["Nairobi", "Quito", "Perth", "Bergen"]) expect(country[city!], city).toMatchObject({ value: TRUE[city], state: "confirmed" });
  expect(country.Kochi).toMatchObject({ state: "doubted" });
});
it("never confirms a wrong answer, whichever reply is broken and however", async () => {
  let broken = 0, confirmed = 0, blanks = 0;
  const wrong: string[] = [];
  for (const [table, services] of [[cities, ["geo", "brief"]], [firms, ["pages"]]] as const) {
    for (const [fault, damage] of Object.entries(FAULTS)) for (const service of services) for (const [name] of table.rows) {
      broken++;
      const { cells } = await run(table, (id, asked, raw) => (id === service && asked === name ? damage(id, raw) : raw));
      for (const [r, row] of cells.entries()) for (const [c, cell] of row.entries()) {
        if (!cell) continue;
        if (!cell.value) blanks++;
        if (cell.state !== "confirmed") continue;
        confirmed++;
        const truth = c === 1 ? TRUE[table.rows[r]![0]!] : CITY[table.rows[r]![0]!]?.[1];
        if (!truth || !matches(cell.value, truth)) wrong.push(`${fault} in ${service} for ${name}: ${table.rows[r]![0]} = ${cell.value}`);
      }
    }
  }
  console.log(`FAULTS ${JSON.stringify({ broken, confirmed, blanks, wrongConfirmed: wrong.length })}`);
  expect(wrong).toEqual([]);
  expect(broken).toBeGreaterThan(150);
  expect(confirmed).toBeGreaterThan(200);
}, 60_000);
