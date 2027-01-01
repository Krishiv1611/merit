/** Where does each number in a message come from? Used by merit.mjs, which carries a copy, and by the site. No model, no guess. */
export const sources = /*sources*/function (message, { facts = [], rates = [], literals = [], now = Date.now() } = {}) {
  const SIGNS = { "₹": ["INR"], Rs: ["INR"], "Rs.": ["INR"], rupees: ["INR"], $: ["USD", "CAD", "AUD", "NZD", "SGD", "HKD", "MXN"], dollars: ["USD", "CAD", "AUD", "NZD", "SGD", "HKD"], "€": ["EUR"], euros: ["EUR"], "£": ["GBP"], pounds: ["GBP"], "¥": ["JPY", "CNY"], yen: ["JPY"], "₩": ["KRW"], "₺": ["TRY"], "₦": ["NGN"], "₫": ["VND"], "฿": ["THB"], "₽": ["RUB"], "zł": ["PLN"], "₱": ["PHP"], "₴": ["UAH"], "₪": ["ILS"] };
  const signs = Object.keys(SIGNS).map((s) => s.replace(/[$.]/g, "\\$&")).sort((a, b) => b.length - a.length).join("|");
  const before = new RegExp(`(${signs}|\\b[A-Z]{3})\\s?$`), after = new RegExp(`^\\s?(${signs}|[A-Z]{3}\\b)`);
  const fresh = (x) => now - x.at <= 30 * 60_000, known = { facts: facts.filter(fresh), rates: rates.filter(fresh).reverse() };
  const when = (at) => { const m = Math.round((now - at) / 60_000); return m < 1 ? "just now" : `${m} minute${m === 1 ? "" : "s"} earlier`; };
  const all = [...message.matchAll(/\d[\d,]*(?:\.\d+)?/g)].map((m) => {
    const text = m[0].replace(/,+$/, ""), end = m.index + text.length;
    const sign = before.exec(message.slice(Math.max(0, m.index - 5), m.index))?.[1], tail = sign ? null : after.exec(message.slice(end, end + 9))?.[1], money = SIGNS[sign ?? tail] ?? (/^[A-Z]{3}$/.test(sign ?? tail ?? "") && rates.some((r) => [r.from, r.to].includes(sign ?? tail)) ? [sign ?? tail] : /^(USD|EUR|INR|GBP|JPY|CNY|KRW|AUD|CAD|CHF|SGD|AED|BRL|ZAR|MXN)$/.test(sign ?? tail ?? "") ? [sign ?? tail] : null);
    return { text, at: [m.index, end], value: Number(text.replace(/,/g, "")), half: 0.5 * 10 ** -(text.split(".")[1]?.length ?? 0), digits: text.replace(/\D/g, "").replace(/^0+/, "").length, money, sign, tail };
  });
  const said = (r) => `${r.by} said ${r.rate}, ${when(r.at)}.${r.agrees ? ` ${r.agrees} agrees.` : ""}${r.why ?? r.but ? ` ${r.why ?? r.but}.` : ""}${r.alone ? " Nobody else was asked." : ""}`;
  return all.map((n) => {
    const is = (x) => Math.abs(x - n.value) <= n.half * 1.000001;
    const write = (x, to) => { const number = x.toLocaleString(to === "INR" ? "en-IN" : "en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }); return n.sign ? `${n.sign}${n.sign.length > 1 ? " " : ""}${number}` : `${number} ${n.tail}`; };
    const mine = n.money ? known.rates.filter((r) => n.money.includes(r.to)) : [], loose = [...new Set([...literals, ...all.filter((x) => x !== n).map((x) => x.value)])].filter((b) => b > 0 && b !== 1);
    // When the message names amounts in the rate's own money, only those count. When it names other money, this rate explains nothing. A number from somewhere in the code must not explain a price away.
    const basesOf = (r) => { const named = all.filter((x) => x !== n && x.money?.includes(r.from) && x.value !== 1).map((x) => x.value); return named.length ? named : all.some((x) => x !== n && x.money && !x.money.some((m) => n.money?.includes(m))) ? [] : loose; };
    const give = (kind, says) => ({ text: n.text, at: n.at, kind, says, money: Boolean(n.money) });
    if (n.digits >= 3) {
      for (const r of mine) for (const b of basesOf(r)) if (is(b * r.rate)) {
        const other = basesOf(r).find((x) => x !== b && [-3, -2, -1, 1, 2, 3].some((k) => Math.abs(x / b / 10 ** k - 1) < 1e-9));
        return other ? give("moved", `${b} × ${r.rate}. But your agent also wrote ${other}, and ${other} × ${r.rate} is ${write(other * r.rate, r.to)}.`) : give("sum", `${b} × ${r.rate}. ${said(r)}`);
      }
      for (const r of mine) if (is(r.rate)) return give("service", said(r));
      for (const r of mine) for (const b of basesOf(r)) if (!Number.isInteger(Math.log10(b))) for (const k of [-3, -2, -1, 1, 2, 3]) if (is(b * r.rate * 10 ** k)) return give("moved", `Not ${b} × ${r.rate}. That is ${write(b * r.rate, r.to)}. The decimal point moved.`);
    }
    const fact = n.digits >= 2 ? (known.facts.find((f) => f.value === n.value) ?? known.facts.find((f) => is(f.value))) : null;
    if (fact) return give("service", `${fact.by}, ${fact.near ? `in “${fact.near}”` : fact.path}, ${when(fact.at)}.${n.digits < 4 ? " Short numbers match easily, so look twice." : ""}`);
    // Only when the message itself names one amount in the other money is it clear what should have been multiplied.
    const r = mine[0], from = r ? all.filter((x) => x !== n && x.money?.includes(r.from)) : [], hint = from.length === 1 ? ` ${from[0].value} × ${r.rate} would be ${write(from[0].value * r.rate, r.to)}.` : "";
    return literals.includes(n.value) ? give("agent", `Your agent wrote this. Merit saw no service say it.${hint}`) : give("none", `No source found.${hint}`);
  });
}/*sources*/;
