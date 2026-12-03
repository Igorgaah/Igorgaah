// Solo-leveling style dungeon contribution graph (no dependencies, Node 18+)
// Each contribution day is a monster. A hunter walks the lane, clears the dungeon
// week by week, levels up, defeats the boss from the Gate and raises the shadows.
// Usage: GITHUB_TOKEN=xxx node scripts/dungeon.mjs <username> [outDir]
//        node scripts/dungeon.mjs --demo [outDir]
import { mkdirSync, writeFileSync } from "node:fs";

const args = process.argv.slice(2);
const demo = args.includes("--demo");
const rest = args.filter((a) => a !== "--demo");
const user = demo ? "demo" : rest[0];
const outDir = (demo ? rest[0] : rest[1]) || "dist";

const LEVELS = { NONE: 0, FIRST_QUARTILE: 1, SECOND_QUARTILE: 2, THIRD_QUARTILE: 3, FOURTH_QUARTILE: 4 };

// ---------- seeded random ----------
let seed = 2077;
const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);

// ---------- data ----------
async function fetchWeeks(login) {
  const token = process.env.GITHUB_TOKEN;
  if (!token) throw new Error("GITHUB_TOKEN is required");
  const query = `query($login:String!){user(login:$login){contributionsCollection{contributionCalendar{totalContributions weeks{contributionDays{weekday contributionLevel contributionCount}}}}}}`;
  const res = await fetch("https://api.github.com/graphql", {
    method: "POST",
    headers: { Authorization: `bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ query, variables: { login } }),
  });
  const json = await res.json();
  if (json.errors) throw new Error(JSON.stringify(json.errors));
  const cal = json.data.user.contributionsCollection.contributionCalendar;
  const weeks = cal.weeks.map((w) =>
    w.contributionDays.map((d) => ({ y: d.weekday, level: LEVELS[d.contributionLevel] ?? 0, count: d.contributionCount }))
  );
  return { weeks, total: cal.totalContributions };
}

function demoWeeks() {
  const weeks = [];
  let total = 0;
  for (let x = 0; x < 53; x++) {
    const days = [];
    for (let y = 0; y < 7; y++) {
      const r = rnd();
      const level = r < 0.55 ? 0 : r < 0.75 ? 1 : r < 0.87 ? 2 : r < 0.95 ? 3 : 4;
      const count = level ? level * 2 + Math.floor(rnd() * 4) : 0;
      total += count;
      days.push({ y, level, count });
    }
    weeks.push(days);
  }
  return { weeks, total };
}

// ---------- themes ----------
const THEMES = {
  dark: {
    bg: "#0a0a0f",
    empty: "#16161f",
    monster: ["", "#3b1d6e", "#5b21b6", "#7c3aed", "#a259ff"],
    shadow: ["", "#1f1430", "#2a1a40", "#382057", "#4a2a75"],
    mEye: "#f87171",
    sEye: "#d8b4fe",
    flash: "#ffffff",
    hud: "#a259ff",
    text: "#e9d5ff",
    dim: "#2a1a40",
    ground: "#3b2160",
    gate: "#7c3aed",
    gold: "#facc15",
    rank: "#e879f9",
  },
  light: {
    bg: "#ffffff",
    empty: "#ebedf0",
    monster: ["", "#e9d5ff", "#c084fc", "#a259ff", "#7c3aed"],
    shadow: ["", "#d4d4d8", "#a1a1aa", "#52525b", "#18181b"],
    mEye: "#dc2626",
    sEye: "#a259ff",
    flash: "#0f0f14",
    hud: "#7c3aed",
    text: "#4c1d95",
    dim: "#ede9fe",
    ground: "#c4b5fd",
    gate: "#7c3aed",
    gold: "#ca8a04",
    rank: "#a21caf",
  },
};

// ---------- sprites (pixel maps) ----------
const HERO = [
  "...hhhh...",
  "..hhhhhh..",
  "..hhsese..",
  "..hhssss..",
  "...pppp...",
  "..cccccck.",
  ".sccccccbb",
  "..cccccc.b",
  "..cccccc..",
];
const LEGS_A = ["...cc.cc..", "...cc.cc..", "..bb..bb.."];
const LEGS_B = ["...cccc...", "..cc..cc..", ".bb....bb."];
const HERO_COLORS = { h: "#1c1626", s: "#e7c3a0", e: "#d8b4fe", p: "#7c3aed", c: "#2e2a3a", k: "#94a3b8", b: "#c4b5fd" };
const BOOT = "#0f172a";

const BOSS = [
  "..x........x..",
  "..xx......xx..",
  "...xbbbbbbx...",
  "..bbbbbbbbbb..",
  "..bbrbbbbrbb..",
  "..bbbbbbbbbb..",
  "...bbmmmmbb...",
  ".bbbbbbbbbbbb.",
  "bbbbbbbbbbbbbb",
  "bb.bbbbbbbb.bb",
  "bb.bbbbbbbb.bb",
  "...bbbbbbbb...",
  "...bbb..bbb...",
  "..bbbb..bbbb..",
];

function pixels(map, colors, ox, oy, p, override = {}) {
  const out = [];
  map.forEach((row, y) => {
    let x = 0;
    while (x < row.length) {
      const ch = row[x];
      if (ch === ".") { x++; continue; }
      let run = 1;
      while (x + run < row.length && row[x + run] === ch) run++;
      const col = override[ch] ?? colors[ch];
      out.push(`<rect x="${f(ox + x * p)}" y="${f(oy + y * p)}" width="${run * p}" height="${p}" fill="${col}"/>`);
      x += run;
    }
  });
  return out.join("");
}

// ---------- geometry ----------
const CELL = 11;
const GAP = 3;
const PITCH = CELL + GAP;
const MX = 24;
const TOP = 44;
const ARENA = 92;
const PX = 2; // sprite pixel size

const f = (n) => Math.round(n * 100) / 100;
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;");

const RANKS = [["E", 0], ["D", 50], ["C", 200], ["B", 500], ["A", 1000], ["S", 2000]];
const rankOf = (xp) => RANKS.filter(([, min]) => xp >= min).pop()[0];
const levelOf = (xp) => Math.max(1, Math.floor(Math.sqrt(xp)));

function build({ weeks, total }, theme) {
  const T = THEMES[theme];
  const cols = weeks.length;
  const gridRight = MX + cols * PITCH - GAP;
  const W = gridRight + ARENA;
  const gridBottom = TOP + 7 * PITCH - GAP;
  const gridMid = (TOP + gridBottom) / 2;
  const groundY = gridBottom + 52;
  const H = groundY + 40;
  const arenaCx = gridRight + ARENA / 2 - 6;
  const heroW = 10 * PX;
  const heroH = (HERO.length + 3) * PX;

  // ---------- timeline ----------
  const INTRO = 0.9;
  const SPEED = 230; // px/s
  const ATK = 0.3;
  let t = INTRO;
  let x = 2; // hero left edge
  const heroKeys = [[0, x], [INTRO, x]];
  const columns = [];
  let xp = 0;
  let level = 1;
  let rank = "E";
  const levelSpans = [[0, 1]];
  const rankSpans = [[0, "E"]];
  const popups = [];
  let lastPopup = -9;
  const xpKeys = [[0, 0]];

  weeks.forEach((days, c) => {
    const cx = MX + c * PITCH + CELL / 2;
    const target = cx - heroW + 2;
    t += Math.abs(target - x) / SPEED;
    x = target;
    heroKeys.push([t, x]);
    const active = days.filter((d) => d.level > 0);
    if (!active.length) return;
    const hit = t + 0.06;
    const dmg = active.reduce((s, d) => s + (d.count || d.level), 0);
    columns.push({ c, cx, hit, dmg, crit: active.some((d) => d.level === 4) });
    xp += dmg;
    xpKeys.push([hit, Math.min(1, xp / Math.max(1, total))]);
    const lv = levelOf(xp);
    const rk = rankOf(xp);
    if (rk !== rank) {
      rank = rk;
      rankSpans.push([hit, rk]);
      popups.push({ t: hit + 0.05, x: cx, text: `RANK UP · ${rk}`, color: T.rank, dy: 0 });
      lastPopup = hit;
    } else if (lv !== level && hit - lastPopup > 0.75) {
      popups.push({ t: hit + 0.05, x: cx, text: "LEVEL UP!", color: T.gold, dy: 0 });
      lastPopup = hit;
    }
    if (lv !== level) { level = lv; levelSpans.push([hit, lv]); }
    t += ATK;
    heroKeys.push([t, x]);
  });

  // boss phase
  const bossX = arenaCx - (14 * PX) / 2;
  const bossY = groundY - BOSS.length * PX;
  const tBoss = t + 0.1;
  const fightX = bossX - heroW - 4;
  t += Math.abs(fightX - x) / SPEED;
  x = fightX;
  heroKeys.push([t, x]);
  let tf = Math.max(t, tBoss + 0.7);
  heroKeys.push([tf, x]);
  const bossHits = [];
  for (let i = 0; i < 4; i++) { tf += 0.3; bossHits.push(tf); }
  const tDeath = tf + 0.12;
  const tArise = tDeath + 0.45;
  const tFade = tArise + 2.4;
  const D = f(tFade + 0.75);
  const tReset = D - 0.15;
  heroKeys.push([D, x]);
  if (xp < total) xpKeys.push([bossHits[3], 1]);

  const P = (tt) => `${Math.min(100, Math.max(0, (tt / D) * 100)).toFixed(3)}%`;
  const css = [];
  const svg = [];

  // ---------- defs ----------
  svg.push(
    `<defs><filter id="glow" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="2.4" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>` +
      `<radialGradient id="gate"><stop offset="0" stop-color="${T.bg}"/><stop offset=".55" stop-color="${T.gate}" stop-opacity=".35"/><stop offset="1" stop-color="${T.gate}" stop-opacity="0"/></radialGradient></defs>`
  );
  svg.push(`<rect width="${W}" height="${H}" rx="8" fill="${T.bg}"/>`);

  // ---------- shared css ----------
  css.push(
    `text{font-family:ui-monospace,SFMono-Regular,Consolas,monospace}`,
    `.o{opacity:0}`,
    `.la{animation:la .36s steps(1) infinite}.lb{animation:lb .36s steps(1) infinite}`,
    `@keyframes la{0%{opacity:1}50%{opacity:0}}@keyframes lb{0%{opacity:0}50%{opacity:1}}`,
    `.bob{animation:bob .36s steps(1) infinite}@keyframes bob{0%{transform:translateY(0)}50%{transform:translateY(-1px)}}`,
    `.gp{animation:gp 2.2s ease-in-out infinite;transform-box:fill-box;transform-origin:center}@keyframes gp{0%,100%{opacity:.75;transform:scale(1)}50%{opacity:1;transform:scale(1.06)}}`,
    `@keyframes sl{0%{opacity:1;transform:scaleY(.2)}${P(0.06)}{opacity:1;transform:scaleY(1)}${P(0.2)}{opacity:0;transform:scaleY(1)}100%{opacity:0}}`,
    `.sl{transform-box:fill-box;transform-origin:left center}`,
    `@keyframes bm{0%{opacity:0}${P(0.03)}{opacity:.85}${P(0.22)}{opacity:0}100%{opacity:0}}`,
    `@keyframes dn{0%{opacity:1;transform:translateY(0)}${P(0.55)}{opacity:1;transform:translateY(-14px)}${P(0.75)}{opacity:0;transform:translateY(-18px)}100%{opacity:0}}`,
    `@keyframes pu{0%{opacity:0;transform:translateY(4px)}${P(0.1)}{opacity:1;transform:translateY(0)}${P(0.8)}{opacity:1;transform:translateY(-6px)}${P(1)}{opacity:0;transform:translateY(-8px)}100%{opacity:0}}`
  );

  // ---------- HUD ----------
  const barX = MX + 70;
  const barW = W - MX - 92 - barX;
  svg.push(`<text x="${MX}" y="22" fill="${T.hud}" font-size="11" letter-spacing="1.5">LV.</text>`);
  levelSpans.forEach(([ts, lv], i) => {
    const te = i + 1 < levelSpans.length ? levelSpans[i + 1][0] : D + 1;
    css.push(`@keyframes lv${i}{0%{opacity:${ts === 0 ? 1 : 0}}${P(ts)}{opacity:${ts === 0 ? 1 : 0}}${P(ts + 0.001)}{opacity:1}${P(te)}{opacity:1}${P(te + 0.001)}{opacity:0}100%{opacity:${te > D ? 1 : 0}}}`);
    svg.push(`<text x="${MX + 26}" y="22" fill="${T.text}" font-size="11" font-weight="700" letter-spacing="1" style="animation:lv${i} ${D}s linear infinite">${lv}</text>`);
  });
  svg.push(`<text x="${barX}" y="13" fill="${T.hud}" font-size="7" letter-spacing="1.5">EXP</text>`);
  svg.push(`<rect x="${barX}" y="16" width="${barW}" height="6" rx="3" fill="${T.dim}"/>`);
  css.push(`@keyframes xp{${xpKeys.map(([tt, v]) => `${P(tt)}{transform:scaleX(${f(v)})}`).join("")}${P(tReset)}{transform:scaleX(1)}${P(tReset + 0.01)}{transform:scaleX(0)}100%{transform:scaleX(0)}}`);
  svg.push(`<rect x="${barX}" y="16" width="${barW}" height="6" rx="3" fill="${T.hud}" style="transform-box:fill-box;transform-origin:left center;animation:xp ${D}s linear infinite"/>`);
  svg.push(`<text x="${W - MX - 18}" y="22" text-anchor="end" fill="${T.hud}" font-size="11" letter-spacing="1.5">RANK</text>`);
  rankSpans.forEach(([ts, rk], i) => {
    const te = i + 1 < rankSpans.length ? rankSpans[i + 1][0] : D + 1;
    css.push(`@keyframes rk${i}{0%{opacity:${ts === 0 ? 1 : 0}}${P(ts)}{opacity:${ts === 0 ? 1 : 0}}${P(ts + 0.001)}{opacity:1}${P(te)}{opacity:1}${P(te + 0.001)}{opacity:0}100%{opacity:${te > D ? 1 : 0}}}`);
    svg.push(`<text x="${W - MX}" y="22" text-anchor="end" fill="${T.rank}" font-size="13" font-weight="700" style="animation:rk${i} ${D}s linear infinite">${rk}</text>`);
  });

  // ---------- grid: empty cells + monsters ----------
  const hitOf = new Map(columns.map((c) => [c.c, c]));
  weeks.forEach((days, c) => {
    const col = hitOf.get(c);
    days.forEach((d) => {
      const px = MX + c * PITCH;
      const py = TOP + d.y * PITCH;
      if (!d.level) {
        svg.push(`<rect x="${px}" y="${py}" width="${CELL}" height="${CELL}" rx="2" fill="${T.empty}"/>`);
        return;
      }
      svg.push(`<rect x="${px}" y="${py}" width="${CELL}" height="${CELL}" rx="2" fill="${T.monster[d.level]}" class="m${c}_${d.level}"/>`);
      svg.push(`<rect x="${f(px + 2.6)}" y="${f(py + 4)}" width="1.8" height="1.8" fill="${T.mEye}" class="e${c}"/><rect x="${f(px + 6.6)}" y="${f(py + 4)}" width="1.8" height="1.8" fill="${T.mEye}" class="e${c}"/>`);
    });
    if (!col) return;
    const h = col.hit;
    const levels = [...new Set(days.filter((d) => d.level).map((d) => d.level))];
    for (const L of levels) {
      const M = T.monster[L];
      const S = T.shadow[L];
      css.push(`.m${c}_${L}{animation:m${c}_${L} ${D}s linear infinite}@keyframes m${c}_${L}{0%{fill:${M}}${P(h)}{fill:${M}}${P(h + 0.01)}{fill:${T.flash}}${P(h + 0.09)}{fill:${S}}${P(tReset)}{fill:${S}}${P(tReset + 0.01)}{fill:${M}}100%{fill:${M}}}`);
    }
    css.push(`.e${c}{animation:e${c} ${D}s linear infinite}@keyframes e${c}{0%{fill:${T.mEye}}${P(h)}{fill:${T.mEye}}${P(h + 0.09)}{fill:${T.sEye}}${P(tArise)}{fill:${T.sEye}}${P(tArise + 0.25)}{fill:#faf5ff}${P(tArise + 1.2)}{fill:${T.sEye}}${P(tReset)}{fill:${T.sEye}}${P(tReset + 0.01)}{fill:${T.mEye}}100%{fill:${T.mEye}}}`);
  });

  // ---------- gate (arena) ----------
  svg.push(`<g class="gp"><ellipse cx="${f(arenaCx)}" cy="${f(gridMid)}" rx="26" ry="46" fill="url(#gate)"/><ellipse cx="${f(arenaCx)}" cy="${f(gridMid)}" rx="15" ry="36" fill="none" stroke="${T.gate}" stroke-width="2" filter="url(#glow)"/></g>`);
  svg.push(`<text x="${f(arenaCx)}" y="${TOP - 5}" text-anchor="middle" fill="${T.hud}" font-size="7" letter-spacing="2">GATE</text>`);

  // ---------- ground ----------
  svg.push(`<line x1="${MX - 12}" y1="${groundY + 0.5}" x2="${W - MX + 12}" y2="${groundY + 0.5}" stroke="${T.ground}" stroke-width="1" stroke-dasharray="2 3"/>`);

  // ---------- strikes ----------
  columns.forEach((col) => {
    const d = f(col.hit);
    svg.push(`<rect x="${f(col.cx - 1)}" y="${TOP - 3}" width="2" height="${f(groundY - 26 - TOP + 3)}" rx="1" fill="${T.hud}" filter="url(#glow)" class="o" style="animation:bm ${D}s linear ${d}s infinite"/>`);
    svg.push(`<path class="o sl" d="M${f(col.cx - 3)} ${groundY - 25} Q${f(col.cx + 11)} ${groundY - 13} ${f(col.cx - 3)} ${groundY - 1} Q${f(col.cx + 5)} ${groundY - 13} ${f(col.cx - 3)} ${groundY - 25}Z" fill="${T.hud}" style="animation:sl ${D}s linear ${d}s infinite"/>`);
    svg.push(`<text x="${f(col.cx + 6)}" y="${groundY - heroH - 4}" text-anchor="middle" font-size="${col.crit ? 10 : 8}" font-weight="700" fill="${col.crit ? T.gold : T.text}" class="o" style="animation:dn ${D}s linear ${d}s infinite">-${col.dmg}${col.crit ? "!" : ""}</text>`);
  });
  bossHits.forEach((bh, i) => {
    const sx = bossX - 2;
    svg.push(`<path class="o sl" d="M${f(sx - 3)} ${groundY - 30} Q${f(sx + 13)} ${groundY - 15} ${f(sx - 3)} ${groundY - 1} Q${f(sx + 6)} ${groundY - 15} ${f(sx - 3)} ${groundY - 30}Z" fill="${T.hud}" style="animation:sl ${D}s linear ${f(bh)}s infinite"/>`);
    svg.push(`<text x="${f(arenaCx + (i % 2 ? 8 : -8))}" y="${bossY - 14}" text-anchor="middle" font-size="${i === 3 ? 11 : 9}" font-weight="700" fill="${i === 3 ? T.gold : T.text}" class="o" style="animation:dn ${D}s linear ${f(bh)}s infinite">-${[128, 256, 512, 9999][i]}${i === 3 ? "!" : ""}</text>`);
  });

  // ---------- popups ----------
  popups.forEach((p) => {
    svg.push(`<text x="${f(Math.min(Math.max(p.x, MX + 30), gridRight - 30))}" y="${groundY - heroH - 26}" text-anchor="middle" font-size="9" font-weight="700" letter-spacing="1" fill="${p.color}" class="o" style="animation:pu ${D}s linear ${f(p.t)}s infinite">${esc(p.text)}</text>`);
  });

  // ---------- boss ----------
  const bossColors = { x: T.monster[4], b: T.monster[2], r: T.mEye, m: T.bg };
  const shadowColors = { x: T.shadow[4], b: T.shadow[2], r: T.sEye, m: T.bg };
  const hitFlash = bossHits.map((bh) => `${P(bh)}{opacity:1}${P(bh + 0.01)}{opacity:.25}${P(bh + 0.08)}{opacity:1}`).join("");
  css.push(`@keyframes bs{0%{opacity:0;transform:translateY(-${f(groundY - gridMid)}px)}${P(tBoss)}{opacity:0;transform:translateY(-${f(groundY - gridMid)}px)}${P(tBoss + 0.55)}{opacity:1;transform:translateY(0)}${hitFlash}${P(tDeath)}{opacity:1;transform:translateY(0)}${P(tDeath + 0.3)}{opacity:0;transform:translateY(0)}100%{opacity:0;transform:translateY(0)}}`);
  css.push(`@keyframes bz{0%{opacity:0}${P(tDeath)}{opacity:0}${P(tDeath + 0.3)}{opacity:1}${P(tFade)}{opacity:1}100%{opacity:1}}`);
  svg.push(`<g class="o" style="animation:bs ${D}s linear infinite">${pixels(BOSS, bossColors, bossX, bossY, PX)}</g>`);
  svg.push(`<g class="o" style="animation:bz ${D}s linear infinite">${pixels(BOSS, shadowColors, bossX, bossY, PX)}</g>`);
  // boss hp bar
  const hpW = 34;
  const hpX = arenaCx - hpW / 2;
  const hpY = bossY - 8;
  css.push(`@keyframes hb{0%{opacity:0}${P(tBoss + 0.4)}{opacity:0}${P(tBoss + 0.55)}{opacity:1}${P(tDeath)}{opacity:1}${P(tDeath + 0.2)}{opacity:0}100%{opacity:0}}`);
  css.push(`@keyframes hp{0%{transform:scaleX(1)}${bossHits.map((bh, i) => `${P(bh)}{transform:scaleX(${f(1 - i * 0.25)})}${P(bh + 0.01)}{transform:scaleX(${f(0.75 - i * 0.25)})}`).join("")}100%{transform:scaleX(0)}}`);
  svg.push(`<g class="o" style="animation:hb ${D}s linear infinite"><text x="${f(arenaCx)}" y="${hpY - 3}" text-anchor="middle" font-size="6" letter-spacing="1.5" fill="${T.mEye}">BOSS</text><rect x="${f(hpX)}" y="${hpY}" width="${hpW}" height="3" fill="${T.dim}"/><rect x="${f(hpX)}" y="${hpY}" width="${hpW}" height="3" fill="${T.mEye}" style="transform-box:fill-box;transform-origin:left center;animation:hp ${D}s linear infinite"/></g>`);

  // ---------- hero ----------
  css.push(`@keyframes hero{${heroKeys.map(([tt, hx]) => `${P(tt)}{transform:translateX(${f(hx)}px)}`).join("")}}`);
  const heroTop = groundY - heroH;
  const legsY = heroTop + HERO.length * PX;
  const legColors = { c: HERO_COLORS.c, b: BOOT };
  svg.push(
    `<g style="animation:hero ${D}s linear infinite"><g class="bob">` +
      `<ellipse cx="${heroW / 2}" cy="${groundY}" rx="9" ry="1.6" fill="${T.hud}" opacity=".25"/>` +
      pixels(HERO, HERO_COLORS, 0, heroTop, PX) +
      `<g class="la">${pixels(LEGS_A, legColors, 0, legsY, PX)}</g><g class="lb">${pixels(LEGS_B, legColors, 0, legsY, PX)}</g>` +
      `</g></g>`
  );

  // ---------- ARISE ----------
  const gcx = (MX + gridRight) / 2;
  css.push(`@keyframes ar{0%{opacity:0;transform:scale(.85)}${P(tArise)}{opacity:0;transform:scale(.85)}${P(tArise + 0.35)}{opacity:1;transform:scale(1)}${P(tFade - 0.2)}{opacity:1;transform:scale(1.03)}${P(tFade + 0.2)}{opacity:0;transform:scale(1.03)}100%{opacity:0}}`);
  svg.push(
    `<g class="o" style="transform-box:view-box;transform-origin:${f(gcx)}px ${f(gridMid)}px;animation:ar ${D}s linear infinite">` +
      `<rect x="${f(gcx - 150)}" y="${f(gridMid - 30)}" width="300" height="58" rx="6" fill="${T.bg}" opacity=".82" stroke="${T.hud}" stroke-width="1"/>` +
      `<text x="${f(gcx)}" y="${f(gridMid + 6)}" text-anchor="middle" font-size="30" font-weight="800" letter-spacing="10" fill="${T.hud}" filter="url(#glow)">ARISE.</text>` +
      `<text x="${f(gcx)}" y="${f(gridMid + 20)}" text-anchor="middle" font-size="7.5" letter-spacing="1.5" fill="${T.text}">[SISTEMA] EXTRAÇÃO DE SOMBRAS CONCLUÍDA</text></g>`
  );

  // ---------- footer ----------
  const monsters = weeks.flat().filter((d) => d.level > 0).length;
  svg.push(`<text x="${MX}" y="${H - 12}" fill="${T.hud}" font-size="9" letter-spacing="1">[SISTEMA] ${total} EXP · ${monsters} MONSTROS VIRARAM SOMBRAS NO ÚLTIMO ANO</text>`);

  // ---------- fade overlay ----------
  css.push(`@keyframes fd{0%{opacity:1}${P(0.45)}{opacity:0}${P(tFade)}{opacity:0}${P(tFade + 0.5)}{opacity:1}100%{opacity:1}}`);
  svg.push(`<rect width="${W}" height="${H}" rx="8" fill="${T.bg}" style="animation:fd ${D}s linear infinite"/>`);

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}"><title>Solo leveling dungeon contribution graph</title><style>${css.join("")}</style>${svg.join("")}</svg>`;
}

const data = demo ? demoWeeks() : await fetchWeeks(user);
mkdirSync(outDir, { recursive: true });
for (const theme of ["light", "dark"]) {
  seed = 2077;
  const name = theme === "dark" ? "dungeon-dark.svg" : "dungeon.svg";
  writeFileSync(`${outDir}/${name}`, build(data, theme));
  console.log(`wrote ${outDir}/${name}`);
}
