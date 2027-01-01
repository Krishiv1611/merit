/**
 * What can be checked in a message, and what may be said about it: package versions and GitHub projects.
 * Used by merit.mjs, which carries a copy, and by the site. No model. It never says "safe": a wrong name and a package
 * without known holes look the same to OSV.
 */
const all = /*claims*/(() => {
  /** Words that stand before a version without being a package. */
  const NO = new Set("above affected below current fixed installed last latest least minimum new newer newest old older patched previous recent released stable supported unreleased upcoming vulnerable a an and at after android before bun by build chapter chrome debian deno docker edge figure firefox from go golang in ios ip is it java macos mysql net node nodejs node.js npm of on or pip php pnpm postgres postgresql python redis release ruby rust safari section step than the to ubuntu until up update upgrade use using v ver version versions was windows with yarn".split(" "));
  const HINTS = { npm: /\bnpm\b|\byarn\b|\bpnpm\b|package\.json|node_modules/i, PyPI: /\bPyPI\b|\bpip3? install\b|requirements\.txt|pyproject\.toml/i, "crates.io": /crates\.io|\bcargo (add|install)\b|Cargo\.toml/i, RubyGems: /\brubygems\b|\bgem install\b|\bGemfile\b/i, Go: /\bgo get\b|\bgo\.mod\b/i };
  const claims = (message) => {
    const one = (text) => { const named = Object.keys(HINTS).filter((k) => HINTS[k].test(text)); return named.length === 1 ? named[0] : null; };
    // Its own line counts. For a line of a list, also the line above the list. Its neighbours in the list may be about something else.
    const lines = message.split("\n"), near = (m) => {
      let i = message.slice(0, m.index).split("\n").length - 1, list = /^\s*(?:[-*•]|\d+[.)])\s/.test(lines[i]), found = one(lines[i]);
      while (!found && list && i > 0) { i--; if (/\S/.test(lines[i])) { list = /^\s*(?:[-*•]|\d+[.)])\s/.test(lines[i]); if (!list) found = one(lines[i]); } }
      return found;
    }, packages = [], projects = [];
    const keep = (m, name, version, ecosystem, loose) => { const day = /^0\d|\.0\d|^\d{1,2}\.\d{1,2}\.(19|20)\d\d$/.test(version); if (!(loose && (day || NO.has(name.toLowerCase()))) && !packages.some((p) => p.name.toLowerCase() === name.toLowerCase() && p.version === version && (p.ecosystem === ecosystem || loose))) packages.push({ name, version, ecosystem, at: [m.index, m.index + m[0].length], ...(loose && { loose }) }); };
    for (const m of message.matchAll(/(?<![\w.@/-])((?:[\w-]+\.)+[a-z]{2,}(?:\/[\w.-]+)+)@v(\d+\.\d+\.\d+)(?![\w-]|\.\w)/g)) keep(m, m[1], m[2], "Go");
    for (const m of message.matchAll(/(?<![\w.@/-])(@[\w.-]+\/[\w.-]+|[A-Za-z][\w.-]*)@v?(\d+\.\d+(?:\.\d+)?(?:-[A-Za-z]\w*(?:\.\w+)*)?)(?![\w-]|\.\w)/g)) keep(m, m[1], m[2], m[1].startsWith("@") ? "npm" : near(m));
    for (const m of message.matchAll(/(?<![\w.@/-])([A-Za-z][\w.-]*)(?:\[[\w, -]*\])?\s?==\s?(\d+(?:\.\d+)+)(?![\w-]|\.\w)/g)) if (!NO.has(m[1].toLowerCase()) && (!/\s/.test(m[0]) || near(m) === "PyPI")) keep(m, m[1], m[2], "PyPI");
    for (const m of message.matchAll(/"(@?[a-z][\w./-]*)"\s*:\s*"(\d+\.\d+\.\d+)"/g)) if (!["version", "node", "npm", "pnpm", "yarn"].includes(m[1])) keep(m, m[1], m[2], m[1].startsWith("@") ? "npm" : near(m) ?? "npm");
    for (const m of message.matchAll(/(?<![\w.@/-])([A-Za-z][\w.-]*)\s+from\s+v?\d+(?:\.\d+)+\s+to\s+v?(\d+\.\d+\.\d+)(?![\w-]|\.\w)/g)) keep(m, m[1], m[2], near(m), true);
    for (const m of message.matchAll(/(?<![\w.@/-])([A-Za-z][\w.-]*)\s+v?(\d+\.\d+\.\d+)(?![\w-]|\.\w)/g)) keep(m, m[1], m[2], near(m), true);
    for (const m of message.matchAll(/(?<![\w.-])(?:www\.)?github\.com\/([A-Za-z\d][A-Za-z\d-]*)\/([\w.-]+)/gi)) {
      const owner = m[1], repo = m[2].replace(/\.+$/, "").replace(/\.git$/, "");
      if (repo && !["about", "apps", "collections", "enterprise", "features", "login", "marketplace", "orgs", "search", "settings", "sponsors", "topics", "users"].includes(owner.toLowerCase()) && !projects.some((p) => `${p.owner}/${p.repo}`.toLowerCase() === `${owner}/${repo}`.toLowerCase())) projects.push({ owner, repo, at: [m.index, m.index + m[0].length] });
    }
    // The same version written in two ways, such as django@5.2.8 and django==5.2.8: one of them says where it is from.
    packages.sort((a, b) => a.at[0] - b.at[0]);
    for (const p of packages.filter((p) => !p.ecosystem)) { const same = packages.filter((q) => q.ecosystem && q.version === p.version && q.name.toLowerCase() === p.name.toLowerCase()); if (same.length === 1) { p.ecosystem = same[0].ecosystem; packages.splice(packages.indexOf(same[0].at[0] > p.at[0] ? same[0] : p), 1); } }
    return { packages, projects };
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
    const unrated = groups.filter((g) => g.rank < 0).length;
    return { count: groups.length, worst: RANK[Math.max(-1, ...groups.map((g) => g.rank))] ?? null, ...(unrated && { unrated }) };
  };
  const parts = (v) => String(v).split(/[-+]/)[0].split(".").map((x) => parseInt(x, 10) || 0);
  const compare = (a, b) => { const [x, y] = [parts(a), parts(b)]; for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) - (y[i] ?? 0); return 0; };
  /** People write "Next.js" and "React". The packages are called next and react. */
  const namesOf = (p, ecosystem) => (ecosystem !== "npm" || !p.loose ? [p.name] : [...new Set([p.name.toLowerCase(), p.name.toLowerCase().replace(/\.js$/, "")])]);
  /** The records in a reply, or null when it is no answer: a failure, an excuse with status 200, or something else. */
  const osvRecords = (reply) => {
    const b = reply?.body;
    if (reply?.status !== 200 || !b || typeof b !== "object" || Array.isArray(b) || (b.vulns === undefined ? Object.keys(b).some((k) => b[k] !== undefined) : !Array.isArray(b.vulns))) return null;
    return { records: b.vulns ?? [], more: Boolean(b.next_page_token) };
  };
  const plain = (name) => String(name).toLowerCase().replace(/[-_.]+/g, "-");
  /** The lowest version of the same main line that is above every fix named here. Only a candidate: some records name no fix, so OSV has to be asked about it too. */
  const fixFor = (version, records, own) => {
    let best = null;
    for (const r of records) {
      if (r.withdrawn) continue;
      for (const { events = [], type } of (r.affected ?? []).filter((a) => !own || (plain(a.package?.name) === plain(own.name) && String(a.package?.ecosystem).split(":")[0] === own.ecosystem)).flatMap((a) => a.ranges ?? [])) {
        if (type === "GIT") continue;
        // One range can open and close several times. What counts is the last opening before this version, and the first fix after it.
        const all = (key) => events.map((e) => e[key]).filter((v) => v !== undefined).sort(compare), before = (key) => all(key).filter((v) => compare(v, version) <= 0).pop();
        const from = before("introduced"), closed = before("fixed"), last = all("last_affected").filter((v) => compare(v, version) < 0).pop(), to = all("fixed").find((v) => compare(v, version) > 0);
        if (from === undefined || (closed && compare(closed, from) >= 0) || (last && compare(last, from) >= 0)) continue;
        // A test release is nothing to recommend.
        if (!to || !/^\d+(\.\d+)*$/.test(to) || parts(to)[0] !== parts(version)[0]) continue;
        if (!best || compare(to, best) > 0) best = to;
      }
    }
    return best;
  };

  /** `found` is one answer for each ecosystem that was asked, or null when OSV gave none. */
  const aboutPackage = (p, found) => {
    const name = `${p.name} ${p.version}`;
    if (!found) return { text: `OSV couldn't be asked about ${name}.`, level: "unknown" };
    const RANK = ["LOW", "MODERATE", "HIGH", "CRITICAL"], [hit, ...rest] = found.map((f) => ({ ...f, ...holes(f.records) })).sort((a, b) => Boolean(b.count) - Boolean(a.count) || RANK.indexOf(b.worst) - RANK.indexOf(a.worst) || b.count - a.count), also = rest.find((f) => f.count && f.ecosystem !== hit.ecosystem);
    const many = (n, what = "known hole") => `${n} ${what}${n > 1 ? "s" : ""}`, on = p.ecosystem ? "" : ` on ${hit?.ecosystem}`, END = "The list goes on, and we read only its first page.";
    if (!hit?.count) return found.some((f) => f.more) ? { text: `OSV's list for ${name} goes on, and we read only its first page. That one names no hole.`, level: "unknown" } : { text: `OSV lists no hole in ${name} on ${[...new Set(found.map((f) => f.ecosystem))].join(" or ")}. A wrong name looks the same.`, level: "note" };
    const worst = hit.worst?.toLowerCase(), serious = ["HIGH", "CRITICAL"].includes(hit.worst), extra = also ? ` It also lists ${also.more ? "at least " : ""}${also.count} on ${also.ecosystem}.` : "";
    if (hit.more) return { text: `OSV lists at least ${many(hit.count)} in ${name}${on}${serious ? `, among them a ${worst} one` : ""}. ${END}${extra}`, level: serious ? "bad" : "unknown" };
    // One without a rating may be worse than all the others, unless there is a critical one already.
    const open = hit.worst === "CRITICAL" ? 0 : hit.unrated ?? 0, rated = !worst ? ", without a rating" : hit.count === 1 ? `, rated ${worst}` : open ? `, the worst rated one ${worst}, ${open} without a rating` : `, the worst one ${worst}`;
    return { text: `OSV lists ${many(hit.count)} in ${name}${on}${rated}.${hit.fix && hit.fix.count === 0 ? ` It lists none in ${hit.fix.version}.` : ""}${extra}`, level: serious ? "bad" : open ? "unknown" : "note" };
  };
  const aboutProject = (p, repo, release) => {
    const name = `${p.owner}/${p.repo}`;
    if (repo?.status === 404) return { text: `GitHub doesn't show ${name}: it is private, renamed or not there.`, level: "bad" };
    if (repo?.status !== 200 || typeof repo.body?.archived !== "boolean") return { text: `GitHub couldn't be asked about ${name}.`, level: "unknown" };
    if (repo.body?.archived) return { text: `GitHub: ${name} is archived. Nobody looks after it any more.`, level: "bad" };
    const tag = release?.status === 200 && release.body?.tag_name, day = tag && new Date(release.body.published_at ?? NaN);
    return { text: `GitHub: ${name} is there.${tag ? ` Its newest release is ${tag}${Number.isNaN(day.getTime()) ? "" : `, of ${day.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" })}`}.` : ""}`, level: "note" };
  };
  return { claims, blanks, holes, namesOf, osvRecords, fixFor, aboutPackage, aboutProject };
})()/*claims*/;
export const { claims, blanks, holes, namesOf, osvRecords, fixFor, aboutPackage, aboutProject } = all;
