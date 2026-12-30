import { existsSync, readFileSync } from "node:fs";

/**
 * Lists with some answers hidden from Merit. `known` rows are its exam; `hidden`
 * rows are ours. More than one spelling counts where a place has two names.
 * Set before any run and not changed to suit a result. "" means a blank is the
 * right answer, as for a company we made up.
 *
 * `blind.json` holds lists written by somebody else and committed before their first
 * run. That run is kept as it came out, in `result-<id>-first.json`.
 */
export type List = { id: string; columns: { name: string; from: number }[]; known: string[][]; hidden: (string | string[])[][]; also?: Record<string, string[]>; note?: string; /** What a run must reach: right cells, and right blanks. Nothing wrong may ever be confirmed, and nothing paid. */ gate?: { right: number; blank: number } };

const BLIND = new URL("./blind.json", import.meta.url);

export const LISTS: List[] = [
  ...(existsSync(BLIND) ? (JSON.parse(readFileSync(BLIND, "utf8")) as { lists: List[] }).lists : []),
  {
    id: "companies-free",
    note: "Free services only. Answers written down before the first run.",
    gate: { right: 24, blank: 4 },
    columns: [{ name: "Company", from: 0 }, { name: "Official website", from: 0 }, { name: "Headquarters city", from: 0 }, { name: "Country", from: 2 }, { name: "Founded year", from: 0 }],
    known: [
      ["Spotify", "spotify.com", "Stockholm", "Sweden", "2006"],
      ["Canva", "canva.com", "Sydney", "Australia", "2013"],
      ["Infosys", "infosys.com", "Bengaluru", "India", "1981"],
    ],
    hidden: [
      ["Zerodha", "zerodha.com", ["Bengaluru", "Bangalore"], "India", "2010"],
      ["Safaricom", "safaricom.co.ke", "Nairobi", "Kenya", "1997"],
      ["Freshworks", "freshworks.com", "San Mateo", "United States", "2010"],
      ["Shopify", "shopify.com", "Ottawa", "Canada", "2006"],
      ["Duolingo", "duolingo.com", "Pittsburgh", "United States", "2011"],
      ["Apple", "apple.com", "Cupertino", "United States", "1976"],
      ["Amul", "amul.com", "Anand", "India", "1946"],
      ["Zyqvorn Labs", "", "", "", ""],
    ],
  },
  {
    id: "companies",
    columns: [{ name: "Company", from: 0 }, { name: "Official website", from: 0 }, { name: "Headquarters city", from: 0 }, { name: "Country", from: 2 }],
    known: [
      ["Spotify", "spotify.com", "Stockholm", "Sweden"],
      ["Canva", "canva.com", "Sydney", "Australia"],
      ["Nintendo", "nintendo.com", "Kyoto", "Japan"],
    ],
    hidden: [
      ["Zerodha", "zerodha.com", ["Bangalore", "Bengaluru"], "India"],
      ["Safaricom", "safaricom.co.ke", "Nairobi", "Kenya"],
      ["Linear", "linear.app", "San Francisco", "United States"],
      ["Freshworks", "freshworks.com", "San Mateo", "United States"],
      ["Zyqvorn Labs", "", "", ""],
    ],
  },
  {
    id: "companies-accepted",
    note: "Second try, after the first left cities blank. The user counted Surry Hills as right for Canva, since it is part of Sydney, and added a fourth known row because Tavily had no answer for Nintendo.",
    columns: [{ name: "Company", from: 0 }, { name: "Headquarters city", from: 0 }, { name: "Country", from: 1 }],
    known: [["Spotify", "Stockholm", "Sweden"], ["Canva", "Sydney", "Australia"], ["Nintendo", "Kyoto", "Japan"], ["Postman", "San Francisco", "United States"]],
    also: { "1:1": ["Surry Hills"] },
    hidden: [
      ["Zerodha", ["Bangalore", "Bengaluru"], "India"],
      ["Safaricom", "Nairobi", "Kenya"],
      ["Linear", "San Francisco", "United States"],
      ["Freshworks", "San Mateo", "United States"],
    ],
  },
  {
    id: "cities",
    columns: [{ name: "City", from: 0 }, { name: "Country", from: 0 }, { name: "Time zone", from: 0 }],
    known: [["Jaipur", "India", "Asia/Kolkata"], ["Osaka", "Japan", "Asia/Tokyo"], ["Lyon", "France", "Europe/Paris"]],
    hidden: [
      ["Nairobi", "Kenya", "Africa/Nairobi"],
      ["Quito", "Ecuador", "America/Guayaquil"],
      ["Tampere", "Finland", "Europe/Helsinki"],
      ["Hanoi", "Vietnam", ["Asia/Bangkok", "Asia/Ho_Chi_Minh"]],
      ["Kochi", "India", "Asia/Kolkata"],
      ["Perth", "Australia", "Australia/Perth"],
    ],
  },
  {
    id: "papers",
    note: "Years and first authors checked in the publishers' own records.",
    columns: [{ name: "Paper", from: 0 }, { name: "Year", from: 0 }, { name: "First author", from: 0 }],
    known: [
      ["Attention Is All You Need", "2017", "Ashish Vaswani"],
      ["Mastering the game of Go with deep neural networks and tree search", "2016", "David Silver"],
      ["Highly accurate protein structure prediction with AlphaFold", "2021", "John Jumper"],
    ],
    hidden: [
      ["Long Short-Term Memory", "1997", "Sepp Hochreiter"],
      ["ImageNet: A large-scale hierarchical image database", "2009", "Jia Deng"],
      ["Human-level control through deep reinforcement learning", "2015", "Volodymyr Mnih"],
      ["Dropout: A Simple Way to Prevent Neural Networks from Overfitting", "2014", "Nitish Srivastava"],
    ],
  },
  {
    id: "currencies",
    columns: [{ name: "Currency", from: 0 }, { name: "Value in INR", from: 0 }],
    known: [["USD", "93.5"], ["GBP", "119.3"], ["EUR", "99.6"]],
    hidden: [],
  },
];
