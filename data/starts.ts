import type { Table } from "@/lib/table";

/** Lists that run with one press. The filled rows are the known answers; the rest is left to Merit. */
export const STARTS: { name: string; note: string; table: Table }[] = [
  {
    name: "Cities",
    note: "More than one city is called Kochi. Watch what Merit does with it.",
    table: {
      columns: [{ name: "City", from: 0 }, { name: "Country", from: 0 }, { name: "Time zone", from: 0 }],
      rows: [
        ["Jaipur", "India", "Asia/Kolkata"],
        ["Osaka", "Japan", "Asia/Tokyo"],
        ["Lyon", "France", "Europe/Paris"],
        ["Nairobi", "", ""],
        ["Quito", "", ""],
        ["Kochi", "", ""],
      ],
    },
  },
];
