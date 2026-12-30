import type { Table } from "@/lib/table";

/** Lists that run with one press. The filled rows are the known answers; the rest is left to Merit. */
export const STARTS: { name: string; free: boolean; note: string; table: Table }[] = [
  {
    name: "Companies",
    free: false,
    note: "Zyqvorn Labs is made up. The right answer for it is no answer.",
    table: {
      columns: [{ name: "Company", from: 0 }, { name: "Official website", from: 0 }, { name: "Headquarters city", from: 0 }, { name: "Country", from: 2 }],
      rows: [
        ["Spotify", "spotify.com", "Stockholm", "Sweden"],
        ["Canva", "canva.com", "Sydney", "Australia"],
        ["Nintendo", "nintendo.com", "Kyoto", "Japan"],
        ["Zerodha", "", "", ""],
        ["Linear", "", "", ""],
        ["Zyqvorn Labs", "", "", ""],
      ],
    },
  },
  {
    name: "Cities",
    free: true,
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
  {
    name: "Research papers",
    free: false,
    note: "Years and first authors of the known papers come from their publishers.",
    table: {
      columns: [{ name: "Paper", from: 0 }, { name: "Year", from: 0 }, { name: "First author", from: 0 }],
      rows: [
        ["Attention Is All You Need", "2017", "Ashish Vaswani"],
        ["Mastering the game of Go with deep neural networks and tree search", "2016", "David Silver"],
        ["Highly accurate protein structure prediction with AlphaFold", "2021", "John Jumper"],
        ["Long Short-Term Memory", "", ""],
        ["Human-level control through deep reinforcement learning", "", ""],
      ],
    },
  },
];
