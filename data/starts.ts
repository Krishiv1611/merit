import type { Table } from "@/lib/table";

/** Questions that run with one press. The filled rows are the known answers; the rest is left to Merit. */
export const STARTS: { ask: string; note: string; table: Table }[] = [
  {
    ask: "Where is a company based?",
    note: "Zyqvorn Labs is made up. The right answer for it is no answer.",
    table: {
      columns: [{ name: "Company", from: 0 }, { name: "Headquarters city", from: 0 }, { name: "Official website", from: 0 }],
      rows: [
        ["Spotify", "Stockholm", "spotify.com"],
        ["Canva", "Sydney", "canva.com"],
        ["Infosys", "Bengaluru", "infosys.com"],
        ["Zerodha", "", ""],
        ["Shopify", "", ""],
        ["Freshworks", "", ""],
        ["Zyqvorn Labs", "", ""],
      ],
    },
  },
  {
    ask: "What time zone is a city in?",
    note: "There is a Kochi in Japan and a much bigger one in India. See what Merit says.",
    table: {
      columns: [{ name: "City", from: 0 }, { name: "Time zone", from: 0 }, { name: "Country", from: 0 }],
      rows: [
        ["Jaipur", "Asia/Kolkata", "India"],
        ["Osaka", "Asia/Tokyo", "Japan"],
        ["Lyon", "Europe/Paris", "France"],
        ["Nairobi", "", ""],
        ["Quito", "", ""],
        ["Kochi", "", ""],
      ],
    },
  },
  {
    ask: "What is a currency code called?",
    note: "Try your own code next to the winner.",
    table: {
      columns: [{ name: "Currency code", from: 0 }, { name: "Name", from: 0 }],
      rows: [
        ["USD", "United States Dollar"],
        ["EUR", "Euro"],
        ["JPY", "Japanese Yen"],
        ["INR", ""],
        ["CHF", ""],
        ["ZAR", ""],
      ],
    },
  },
];
