// Solo-leveling style stats card (no dependencies, Node 18+)
// Replaces github-readme-stats: hunter record + elemental affinity (top languages).
// Usage: GITHUB_TOKEN=xxx node scripts/stats.mjs <username> [outDir]
//        node scripts/stats.mjs --demo [outDir]
import { mkdirSync, writeFileSync } from "node:fs";

const args = process.argv.slice(2);
const demo = args.includes("--demo");
const rest = args.filter((a) => a !== "--demo");
const user = demo ? "demo" : rest[0];
const outDir = (demo ? rest[0] : rest[1]) || "dist";

// ---------- status window (edit freely) ----------
const STATUS = {
  info: [
    ["NOME", "Igor Rafael Marcelo Morais"],
    ["CLASSE", "Full Stack Developer"],
    ["TÍTULO", "Arquiteto de Microsserviços"],
    ["GUILDA", "UNIFEI · Eng. da Computação"],
    ["BASE", "Itajubá, MG · Brasil"],
  ],
  attrs: [
    ["FOR", 85, "Backend", "PHP · Laravel · Node · .NET"],
    ["AGI", 80, "Frontend", "React · Next · Angular · TS"],
    ["INT", 85, "Arquitetura", "Microsserviços · APIs REST"],
    ["VIT", 80, "Dados", "MySQL · PostgreSQL · MongoDB"],
    ["PER", 75, "DevOps", "Docker · Linux · Git"],
  ],
};

// languages that would distort the affinity chart (huge files, not hand-written code)
const EXCLUDE = new Set(["Jupyter Notebook"]);

// ---------- data ----------
async function fetchStats(login) {
  const token = process.env.GITHUB_TOKEN;
  if (!token) throw new Error("GITHUB_TOKEN is required");
  const query = `query($login:String!){user(login:$login){
    followers{totalCount}
    contributionsCollection{totalCommitContributions totalPullRequestContributions totalIssueContributions totalPullRequestReviewContributions restrictedContributionsCount contributionCalendar{totalContributions}}
    repositories(ownerAffiliations:OWNER,isFork:false,first:100,orderBy:{field:UPDATED_AT,direction:DESC}){
      totalCount nodes{stargazerCount languages(first:10,orderBy:{field:SIZE,direction:DESC}){edges{size node{name color}}}}
    }}}`;
  const res = await fetch("https://api.github.com/graphql", {
    method: "POST",
    headers: { Authorization: `bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ query, variables: { login } }),
  });
  const json = await res.json();
  if (json.errors) throw new Error(JSON.stringify(json.errors));
  const u = json.data.user;
  const cc = u.contributionsCollection;
  const langs = new Map();
  let stars = 0;
  for (const r of u.repositories.nodes) {
    stars += r.stargazerCount;
    for (const e of r.languages.edges) {
      if (EXCLUDE.has(e.node.name)) continue;
      const cur = langs.get(e.node.name) || { name: e.node.name, color: e.node.color, size: 0 };
      cur.size += e.size;
      langs.set(e.node.name, cur);
    }
  }
  return {
    total: cc.contributionCalendar.totalContributions,
    commits: cc.totalCommitContributions + cc.restrictedContributionsCount,
    prs: cc.totalPullRequestContributions,
    reviews: cc.totalPullRequestReviewContributions,
    issues: cc.totalIssueContributions,
    repos: u.repositories.totalCount,
    stars,
    followers: u.followers.totalCount,
    langs: [...langs.values()],
  };
}

function demoStats() {
  return {
    total: 223, commits: 198, prs: 12, reviews: 3, issues: 4, repos: 27, stars: 9, followers: 15,
    langs: [
      { name: "JavaScript", color: "#f1e05a", size: 900000 },
      { name: "PHP", color: "#4F5D95", size: 640000 },
      { name: "TypeScript", color: "#3178c6", size: 420000 },
      { name: "CSS", color: "#563d7c", size: 210000 },
      { name: "HTML", color: "#e34c26", size: 180000 },
      { name: "C#", color: "#178600", size: 90000 },
      { name: "Python", color: "#3572A5", size: 40000 },
    ],
  };
}

// ---------- themes ----------
const THEMES = {
  dark: { bg: "#0a0a0f", panel: "#0d0a14", border: "#7c3aed", hud: "#a259ff", text: "#e9d5ff", value: "#faf5ff", dim: "#2a1a40", rank: "#e879f9" },
  light: { bg: "#ffffff", panel: "#ffffff", border: "#7c3aed", hud: "#6d28d9", text: "#4c1d95", value: "#18181b", dim: "#ede9fe", rank: "#a21caf" },
};

const RANKS = [["E", 0], ["D", 50], ["C", 200], ["B", 500], ["A", 1000], ["S", 2000]];
const rankOf = (xp) => RANKS.filter(([, min]) => xp >= min).pop()[0];
const levelOf = (xp) => Math.max(1, Math.floor(Math.sqrt(xp)));
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const f = (n) => Math.round(n * 100) / 100;

function build(s, theme) {
  const T = THEMES[theme];
  const W = 820;
  const H = 210;
  const PW = 400;
  const out = [];
  const css = [
    `text{font-family:ui-monospace,SFMono-Regular,Consolas,monospace}`,
    `.in{opacity:0;animation:in .5s ease-out forwards}@keyframes in{from{opacity:0;transform:translateX(-6px)}to{opacity:1;transform:none}}`,
    `.bar{transform-box:fill-box;transform-origin:left center;transform:scaleX(0);animation:grow 1s ease-out forwards}@keyframes grow{to{transform:scaleX(1)}}`,
    `.pulse{animation:pulse 2.4s ease-in-out infinite}@keyframes pulse{0%,100%{opacity:.55}50%{opacity:1}}`,
  ];
  out.push(`<defs><filter id="g" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="2" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs>`);

  const panel = (x, title) => {
    out.push(`<rect x="${x + 0.5}" y="0.5" width="${PW - 1}" height="${H - 1}" rx="6" fill="${T.panel}" stroke="${T.border}" stroke-opacity=".55"/>`);
    out.push(`<rect class="pulse" x="${x + 0.5}" y="0.5" width="${PW - 1}" height="${H - 1}" rx="6" fill="none" stroke="${T.border}" stroke-width="1.2" filter="url(#g)" opacity=".6"/>`);
    out.push(`<text x="${x + PW / 2}" y="24" text-anchor="middle" fill="${T.hud}" font-size="12" font-weight="700" letter-spacing="3">[ ${esc(title)} ]</text>`);
    out.push(`<line x1="${x + 16}" y1="34" x2="${x + PW - 16}" y2="34" stroke="${T.border}" stroke-opacity=".35"/>`);
  };

  // ---- left: hunter record ----
  panel(0, "REGISTRO DO CAÇADOR");
  const rows = [
    ["EXP (último ano)", s.total],
    ["Commits", s.commits],
    ["Pull Requests", s.prs],
    ["Issues", s.issues],
    ["Code Reviews", s.reviews],
    ["Repositórios", s.repos],
    ["Estrelas", s.stars],
  ];
  rows.forEach(([label, val], i) => {
    const y = 56 + i * 20;
    out.push(`<g class="in" style="animation-delay:${f(0.08 * i)}s"><text x="20" y="${y}" fill="${T.text}" font-size="11">${esc(label)}</text><text x="${PW - 120}" y="${y}" text-anchor="end" fill="${T.value}" font-size="11" font-weight="700">${val}</text></g>`);
  });
  // rank emblem
  const rk = rankOf(s.total);
  const cx = PW - 62;
  const cy = 112;
  out.push(`<polygon points="${cx},${cy - 42} ${cx + 36},${cy - 21} ${cx + 36},${cy + 21} ${cx},${cy + 42} ${cx - 36},${cy + 21} ${cx - 36},${cy - 21}" fill="none" stroke="${T.rank}" stroke-width="2" filter="url(#g)" class="pulse"/>`);
  out.push(`<text x="${cx}" y="${cy + 13}" text-anchor="middle" fill="${T.rank}" font-size="38" font-weight="800" filter="url(#g)">${rk}</text>`);
  out.push(`<text x="${cx}" y="${cy - 22}" text-anchor="middle" fill="${T.hud}" font-size="8" letter-spacing="2">RANK</text>`);
  out.push(`<text x="${cx}" y="${cy + 60}" text-anchor="middle" fill="${T.text}" font-size="10" letter-spacing="1">LV. ${levelOf(s.total)}</text>`);

  // ---- right: elemental affinity ----
  const ox = W - PW;
  panel(ox, "AFINIDADE ELEMENTAL");
  const sum = s.langs.reduce((a, l) => a + l.size, 0) || 1;
  const top = [...s.langs].sort((a, b) => b.size - a.size).slice(0, 6);
  const barX = ox + 120;
  const barW = PW - 120 - 62;
  if (!top.length) {
    out.push(`<text x="${ox + PW / 2}" y="${H / 2}" text-anchor="middle" fill="${T.text}" font-size="11">Nenhuma afinidade detectada.</text>`);
  }
  top.forEach((l, i) => {
    const y = 58 + i * 24;
    const p = (l.size / sum) * 100;
    const col = l.color || T.hud;
    out.push(
      `<g class="in" style="animation-delay:${f(0.08 * i)}s">` +
        `<text x="${ox + 20}" y="${y + 4}" fill="${T.text}" font-size="11">${esc(l.name.length > 13 ? l.name.slice(0, 12) + "…" : l.name)}</text>` +
        `<rect x="${barX}" y="${y - 4}" width="${barW}" height="8" rx="4" fill="${T.dim}"/>` +
        `<rect class="bar" style="animation-delay:${f(0.15 + 0.08 * i)}s" x="${barX}" y="${y - 4}" width="${f(Math.max(3, (barW * p) / 100))}" height="8" rx="4" fill="${col}"/>` +
        `<text x="${ox + PW - 20}" y="${y + 4}" text-anchor="end" fill="${T.value}" font-size="10" font-weight="700">${p.toFixed(1)}%</text>` +
        `</g>`
    );
  });

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}"><title>Registro do caçador e afinidade elemental</title><style>${css.join("")}</style>${out.join("")}</svg>`;
}

function buildStatus(s, theme) {
  const T = THEMES[theme];
  const W = 600;
  const H = 300;
  const out = [];
  const css = [
    `text{font-family:ui-monospace,SFMono-Regular,Consolas,monospace}`,
    `.in{opacity:0;animation:in .5s ease-out forwards}@keyframes in{from{opacity:0;transform:translateX(-6px)}to{opacity:1;transform:none}}`,
    `.bar{transform-box:fill-box;transform-origin:left center;transform:scaleX(0);animation:grow 1.1s ease-out forwards}@keyframes grow{to{transform:scaleX(1)}}`,
    `.pulse{animation:pulse 2.4s ease-in-out infinite}@keyframes pulse{0%,100%{opacity:.55}50%{opacity:1}}`,
  ];
  out.push(
    `<defs><filter id="g" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="2" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>` +
      `<linearGradient id="ab" x1="0" x2="1"><stop offset="0" stop-color="${T.border}"/><stop offset="1" stop-color="${T.hud}"/></linearGradient></defs>`
  );
  out.push(`<rect x="0.5" y="0.5" width="${W - 1}" height="${H - 1}" rx="6" fill="${T.panel}" stroke="${T.border}" stroke-opacity=".55"/>`);
  out.push(`<rect class="pulse" x="0.5" y="0.5" width="${W - 1}" height="${H - 1}" rx="6" fill="none" stroke="${T.border}" stroke-width="1.2" filter="url(#g)" opacity=".6"/>`);
  out.push(`<text x="${W / 2}" y="26" text-anchor="middle" fill="${T.hud}" font-size="13" font-weight="700" letter-spacing="4">[ STATUS ]</text>`);
  out.push(`<line x1="16" y1="38" x2="${W - 16}" y2="38" stroke="${T.border}" stroke-opacity=".35"/>`);

  // info rows
  STATUS.info.forEach(([label, val], i) => {
    const y = 62 + i * 19;
    out.push(`<g class="in" style="animation-delay:${f(0.07 * i)}s"><text x="24" y="${y}" fill="${T.hud}" font-size="11" letter-spacing="1">${esc(label)}</text><text x="96" y="${y}" fill="${T.value}" font-size="11.5">${esc(val)}</text></g>`);
  });

  // level + rank block
  const bx = W - 120;
  out.push(`<rect x="${bx}" y="50" width="96" height="88" rx="6" fill="none" stroke="${T.rank}" stroke-opacity=".6" class="pulse"/>`);
  out.push(`<text x="${bx + 48}" y="68" text-anchor="middle" fill="${T.hud}" font-size="8" letter-spacing="2">NÍVEL</text>`);
  out.push(`<text x="${bx + 48}" y="100" text-anchor="middle" fill="${T.value}" font-size="30" font-weight="800"${theme === "dark" ? ` filter="url(#g)"` : ""}>${levelOf(s.total)}</text>`);
  out.push(`<text x="${bx + 48}" y="126" text-anchor="middle" fill="${T.rank}" font-size="11" font-weight="700" letter-spacing="2">RANK ${rankOf(s.total)}</text>`);

  out.push(`<line x1="16" y1="158" x2="${W - 16}" y2="158" stroke="${T.border}" stroke-opacity=".35"/>`);

  // attributes
  const barX = 66;
  const barW = 150;
  STATUS.attrs.forEach(([key, val, area, skills], i) => {
    const y = 184 + i * 22;
    out.push(
      `<g class="in" style="animation-delay:${f(0.35 + 0.07 * i)}s">` +
        `<text x="24" y="${y + 4}" fill="${T.hud}" font-size="11" font-weight="700" letter-spacing="1">${esc(key)}</text>` +
        `<rect x="${barX}" y="${y - 4}" width="${barW}" height="8" rx="4" fill="${T.dim}"/>` +
        `<rect class="bar" style="animation-delay:${f(0.5 + 0.08 * i)}s" x="${barX}" y="${y - 4}" width="${f((barW * val) / 100)}" height="8" rx="4" fill="url(#ab)"/>` +
        `<text x="${barX + barW + 26}" y="${y + 4}" text-anchor="end" fill="${T.value}" font-size="11" font-weight="700">${val}</text>` +
        `<text x="${barX + barW + 40}" y="${y + 4}" fill="${T.hud}" font-size="10.5">${esc(area)}</text>` +
        `<text x="${barX + barW + 124}" y="${y + 4}" fill="${T.text}" font-size="10.5">${esc(skills)}</text>` +
        `</g>`
    );
  });

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}"><title>Janela de status</title><style>${css.join("")}</style>${out.join("")}</svg>`;
}

const data = demo ? demoStats() : await fetchStats(user);
mkdirSync(outDir, { recursive: true });
for (const theme of ["light", "dark"]) {
  const name = theme === "dark" ? "stats-dark.svg" : "stats.svg";
  writeFileSync(`${outDir}/${name}`, build(data, theme));
  console.log(`wrote ${outDir}/${name}`);
  const sname = theme === "dark" ? "status-dark.svg" : "status.svg";
  writeFileSync(`${outDir}/${sname}`, buildStatus(data, theme));
  console.log(`wrote ${outDir}/${sname}`);
}
