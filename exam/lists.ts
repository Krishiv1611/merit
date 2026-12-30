/**
 * Lists with some answers hidden from Merit. `known` rows are its exam; `hidden`
 * rows are ours. More than one spelling counts where a place has two names.
 * Set before any run and not changed to suit a result.
 */
export type List = { id: string; columns: { name: string; from: number }[]; known: string[][]; hidden: (string | string[])[][]; also?: Record<string, string[]>; note?: string };

export const LISTS: List[] = [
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
    id: "currencies",
    columns: [{ name: "Currency", from: 0 }, { name: "Value in INR", from: 0 }],
    known: [["USD", "93.5"], ["GBP", "119.3"], ["EUR", "99.6"]],
    hidden: [],
  },
];
