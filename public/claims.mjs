/**
 * What can be checked in a message, and what may be said about it: package versions and GitHub projects.
 * Used by merit.mjs, which carries a copy, and by the site. No model. It never says "safe": a wrong name and a package
 * without known holes look the same to OSV.
 */
const all = /*claims*/(() => {
  /** Words that stand before a version without being a package. */
  const NO = new Set("a an and at after android before bun by build chapter chrome debian deno docker edge figure firefox from go golang in ios ip is it java macos mysql net node nodejs node.js npm of on or pip php pnpm postgres postgresql python redis release ruby rust safari section step than the to ubuntu until up update upgrade use using v ver version versions was windows with yarn".split(" "));
  const HINTS = { npm: /\bnpm\b|\byarn\b|\bpnpm\b|package\.json|node_modules/i, PyPI: /\bPyPI\b|\bpip3? install\b|requirements\.txt|pyproject\.toml/i, "crates.io": /crates\.io|\bcargo (add|install)\b|Cargo\.toml/i, RubyGems: /\brubygems\b|\bgem install\b|\bGemfile\b/i, Go: /\bgo get\b|\bgo\.mod\b/i };
  const claims = (message) => {
    const named = Object.keys(HINTS).filter((k) => HINTS[k].test(message)), only = named.length === 1 ? named[0] : null, packages = [], projects = [];
    const keep = (m, name, version, ecosystem, loose) => { if (!NO.has(name.toLowerCase()) && !packages.some((p) => p.name.toLowerCase() === name.toLowerCase() && p.version === version)) packages.push({ name, version, ecosystem, at: [m.index, m.index + m[0].length], ...(loose && { loose }) }); };
    for (const m of message.matchAll(/(?<![\w.@/-])(@[\w.-]+\/[\w.-]+|[A-Za-z][\w.-]*)@v?(\d+\.\d+(?:\.\d+)?(?:-[A-Za-z][\w.]*)?)(?![\w-]|\.\w)/g)) keep(m, m[1], m[2], m[1].startsWith("@") ? "npm" : only);
    for (const m of message.matchAll(/(?<![\w.@/-])([A-Za-z][\w.-]*)(?:\[[\w, -]*\])?\s?==\s?(\d+(?:\.\d+)+)(?![\w-]|\.\w)/g)) keep(m, m[1], m[2], "PyPI");
    for (const m of message.matchAll(/"(@?[a-z][\w./-]*)"\s*:\s*"(\d+\.\d+\.\d+)"/g)) keep(m, m[1], m[2], only ?? "npm");
    for (const m of message.matchAll(/(?<![\w.@/-])([A-Za-z][\w.-]*)\s+v?(\d+\.\d+\.\d+)(?![\w-]|\.\w)/g)) keep(m, m[1], m[2], only, true);
    for (const m of message.matchAll(/(?<![\w.-])(?:www\.)?github\.com\/([A-Za-z\d][A-Za-z\d-]*)\/([\w.-]+)/gi)) {
      const owner = m[1], repo = m[2].replace(/\.+$/, "").replace(/\.git$/, "");
      if (repo && !["about", "apps", "collections", "enterprise", "features", "login", "marketplace", "orgs", "search", "settings", "sponsors", "topics", "users"].includes(owner.toLowerCase()) && !projects.some((p) => `${p.owner}/${p.repo}`.toLowerCase() === `${owner}/${repo}`.toLowerCase())) projects.push({ owner, repo, at: [m.index, m.index + m[0].length] });
    }
    return { packages: packages.sort((a, b) => a.at[0] - b.at[0]), projects };
  };

  /** Places that a template or an agent left open. */
  const blanks = (message) => [...message.matchAll(/\[(?:your|my|insert|add|enter|recipient|customer|client|company|sender|name|date|link|phone|title)\b[^\]\n]{0,40}\](?!\()|\{\{[^{}\n]{1,40}\}\}|<(?:your|insert|enter)\b[^<>\n]{0,40}>|(?<=\b(?:hi|hello|dear)\s)(?:undefined|null|NaN)\b|[₹$€£]\s?(?:undefined|null|NaN)\b/gi)].map((m) => ({ text: m[0], at: [m.index, m.index + m[0].length] }));

  /** One hole often has several records, one per database. Those that share a name are the same hole. */
  const holes = (records) => {
    const groups = [], RANK = ["LOW", "MODERATE", "HIGH", "CRITICAL"];
    for (const r of records) {
      if (r.withdrawn) continue;
      const names = new Set([r.id, ...(r.aliases ?? [])]), rank = RANK.indexOf(String(r.database_specific?.severity ?? "").toUpperCase().replace("MEDIUM", "MODERATE")), same = groups.filter((g) => [...names].some((n) => g.names.has(n)));
      const one = { names, rank };
      for (const g of same) { for (const n of g.names) names.add(n); one.rank = Math.max(one.rank, g.rank); groups.splice(groups.indexOf(g), 1); }
      groups.push(one);
    }
    return { count: groups.length, worst: RANK[Math.max(-1, ...groups.map((g) => g.rank))] ?? null };
  };
  const parts = (v) => String(v).split(/[-+]/)[0].split(".").map((x) => parseInt(x, 10) || 0);
  const compare = (a, b) => { const [x, y] = [parts(a), parts(b)]; for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) - (y[i] ?? 0); return 0; };
  /** The lowest version of the same main line in which every one of these is fixed. Null when one of them isn't. */
  const fixFor = (version, records) => {
    let best = null;
    for (const r of records) {
      if (r.withdrawn) continue;
      for (const { events = [], type } of (r.affected ?? []).flatMap((a) => a.ranges ?? [])) {
        if (type === "GIT") continue;
        const from = events.find((e) => e.introduced !== undefined)?.introduced ?? "0", to = events.find((e) => e.fixed !== undefined)?.fixed, last = events.find((e) => e.last_affected !== undefined)?.last_affected;
        if (compare(version, from) < 0 || (to && compare(version, to) >= 0) || (last && compare(version, last) > 0)) continue;
        if (!to || parts(to)[0] !== parts(version)[0]) return null;
        if (!best || compare(to, best) > 0) best = to;
      }
    }
    return best;
  };

  /** `found` is one answer for each ecosystem that was asked, or null when OSV gave none. */
  const aboutPackage = (p, found) => {
    const name = `${p.name} ${p.version}`;
    if (!found) return { text: `OSV couldn't be asked about ${name}.`, level: "unknown" };
    const hit = found.map((f) => ({ ...f, ...holes(f.records) })).sort((a, b) => b.count - a.count)[0];
    if (!hit?.count) return { text: `OSV lists no hole in ${name} on ${found.map((f) => f.ecosystem).join(" or ")}. A wrong name looks the same.`, level: "note" };
    const worst = hit.worst?.toLowerCase();
    return { text: `OSV lists ${hit.count} known hole${hit.count > 1 ? "s" : ""} in ${name}${p.ecosystem ? "" : ` on ${hit.ecosystem}`}${worst ? (hit.count > 1 ? `, the worst one ${worst}` : `, rated ${worst}`) : ""}.${hit.fix && hit.fix.count === 0 ? ` It lists none in ${hit.fix.version}.` : ""}`, level: ["HIGH", "CRITICAL"].includes(hit.worst) ? "bad" : "note" };
  };
  const aboutProject = (p, repo, release) => {
    const name = `${p.owner}/${p.repo}`;
    if (repo?.status === 404) return { text: `GitHub doesn't show ${name}: it is private, renamed or not there.`, level: "bad" };
    if (repo?.status !== 200) return { text: `GitHub couldn't be asked about ${name}.`, level: "unknown" };
    if (repo.body?.archived) return { text: `GitHub: ${name} is archived. Nobody looks after it any more.`, level: "bad" };
    const tag = release?.status === 200 && release.body?.tag_name, day = tag && new Date(release.body.published_at ?? NaN);
    return { text: `GitHub: ${name} is there.${tag ? ` Its newest release is ${tag}${Number.isNaN(day.getTime()) ? "" : `, of ${day.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" })}`}.` : ""}`, level: "note" };
  };
  return { claims, blanks, holes, fixFor, aboutPackage, aboutProject };
})()/*claims*/;
export const { claims, blanks, holes, fixFor, aboutPackage, aboutProject } = all;
