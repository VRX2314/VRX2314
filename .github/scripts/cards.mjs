// Builds the profile's images from public data only: the banner, and an activity card from the
// contribution calendars GitHub shows anyone (github.com/users/<name>/contributions). No token, no
// repo names, no private data: just how many contributions landed on each day, summed across accounts.
// Usage: node .github/scripts/cards.mjs <out-dir>
import fs from "node:fs/promises";
import path from "node:path";

const ACCOUNTS = ["VRX2314", "Vansh-Prodigal"];
const OUT = process.argv[2] || "dist";
const FONT = `-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif`;
const MONO = `ui-monospace, SFMono-Regular, Menlo, Consolas, monospace`;

// the site's palette: black, ash and grey, lit by UV, blue and green
const THEMES = {
  dark: { bg: "#0a0a0f", line: "#1d1e26", fg: "#ecedf3", dim: "#8a8c99", cells: ["#16171e", "#3a2f7a", "#5b4fe0", "#3f8cff", "#3ee0b0"] },
  light: { bg: "#f6f6f9", line: "#e2e3ea", fg: "#14151b", dim: "#6a6c78", cells: ["#e7e8ee", "#c9c1ff", "#8f7cff", "#3f7dff", "#14b98a"] },
};

async function calendar(user) {
  const r = await fetch(`https://github.com/users/${user}/contributions`, { headers: { "user-agent": "profile-cards" } });
  if (!r.ok) throw new Error(`${user}: ${r.status}`);
  const html = await r.text(), days = {}, ids = {};
  for (const m of html.matchAll(/<td\b[^>]*>/g)) {
    const td = m[0], date = td.match(/data-date="([\d-]+)"/)?.[1], id = td.match(/\bid="([^"]+)"/)?.[1];
    if (date && id) { ids[id] = date; days[date] = 0; }
  }
  for (const m of html.matchAll(/<tool-tip\b[^>]*\bfor="([^"]+)"[^>]*>([^<]*)<\/tool-tip>/g)) {
    const date = ids[m[1]], n = m[2].match(/^([\d,]+) contributions?/);
    if (date && n) days[date] = Number(n[1].replace(/,/g, ""));
  }
  if (!Object.keys(days).length) throw new Error(`${user}: no calendar found (GitHub may have changed the page)`);
  return days;
}

function stats(days) {
  const dates = Object.keys(days).sort();
  let total = 0, active = 0, longest = 0, run = 0;
  for (const d of dates) { const n = days[d]; total += n; if (n) { active++; longest = Math.max(longest, ++run); } else run = 0; }
  let current = 0, i = dates.length - 1;
  if (i >= 0 && !days[dates[i]]) i--;   // today isn't over yet
  for (; i >= 0 && days[dates[i]]; i--) current++;
  return { dates, total, active, longest, current };
}

// GitHub's own levels are per account; summed days get theirs from the year's spread
function levels(days, dates) {
  const nz = dates.map((d) => days[d]).filter(Boolean).sort((a, b) => a - b);
  const q = (p) => nz[Math.floor(p * (nz.length - 1))] || 1;
  const cut = [q(0.25), q(0.5), q(0.75)];
  return (n) => (!n ? 0 : n <= cut[0] ? 1 : n <= cut[1] ? 2 : n <= cut[2] ? 3 : 4);
}

const fmt = (n) => n.toLocaleString("en-US");
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;");

function activityCard(days, s, t) {
  const W = 860, H = 292, C = 12, G = 3, X = 32, Y = 154;
  const lv = levels(days, s.dates);
  const first = new Date(s.dates[0] + "T00:00:00Z"), pad = first.getUTCDay();
  let cells = "", months = "", lastMonth = -1, lastCol = -9;
  s.dates.forEach((d, i) => {
    const k = i + pad, col = Math.floor(k / 7), row = k % 7, x = X + col * (C + G), y = Y + row * (C + G);
    const n = days[d];
    cells += `<rect x="${x}" y="${y}" width="${C}" height="${C}" rx="2.5" fill="${t.cells[lv(n)]}"><title>${n} on ${d}</title></rect>`;
    const m = new Date(d + "T00:00:00Z").getUTCMonth();
    if (row === 0 && m !== lastMonth && col - lastCol >= 3 && col < 52) { lastMonth = m; lastCol = col; months += `<text x="${x}" y="${Y - 8}" class="m">${new Date(d).toLocaleString("en-US", { month: "short", timeZone: "UTC" })}</text>`; }
  });
  const legend = t.cells.map((c, i) => `<rect x="${W - 32 - (5 - i) * (C + 3)}" y="${H - 26}" width="${C}" height="${C}" rx="2.5" fill="${c}"/>`).join("");
  const stat = (x, v, label) => `<text x="${x}" y="72" class="v">${v}</text><text x="${x}" y="90" class="l">${label}</text>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${fmt(s.total)} public contributions in the last year">
<style>
  text{font-family:${FONT};fill:${t.fg}}
  .k{font:500 11px ${MONO};letter-spacing:.08em;fill:${t.dim}}
  .big{font-size:34px;font-weight:600;letter-spacing:-.02em}
  .v{font-size:17px;font-weight:600}
  .l{font-size:12px;fill:${t.dim}}
  .m{font:500 10px ${MONO};fill:${t.dim}}
  .say{font-size:14px;font-style:italic;fill:${t.dim}}
</style>
<rect x=".5" y=".5" width="${W - 1}" height="${H - 1}" rx="16" fill="${t.bg}" stroke="${t.line}"/>
<text x="${X}" y="34" class="k">PUBLIC CONTRIBUTIONS · LAST 12 MONTHS</text>
<text x="${X}" y="78" class="big">${fmt(s.total)}</text>
${stat(300, fmt(s.active), "days active")}
${stat(440, `${s.longest} days`, "longest streak")}
${stat(600, `${s.current} days`, "current streak")}
<text x="${X}" y="122" class="say">Alt: “${esc(roast(days, s))}”</text>
${months}${cells}
<text x="${X}" y="${H - 16}" class="m">${esc(ACCOUNTS.map((a) => "@" + a).join(" + "))} · counts only, as GitHub shows them publicly · updated ${s.dates.at(-1)}</text>
${legend}
</svg>`;
}

// light through fluted glass, like vanshshah.dev: a ring of UV, blue and green, blurred, seen through ribs.
// It's the call screen in miniature, and the whole image links to the site. The ring breathes, slowly.
function banner(t, dark) {
  const W = 860, H = 300, cx = 680, cy = 150, R = 112;
  const ribs = Array.from({ length: Math.ceil((W - 420) / 14) }, (_, i) => `<rect x="${420 + i * 14}" y="0" width="14" height="${H}" fill="url(#rib)"/>`).join("");
  const glow = dark ? 1 : 1.1, ink = dark ? "#0a0a0f" : "#ffffff", btn = dark ? "#f2f2f6" : "#14151b";
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="Vansh Shah. He's busy. His agent isn't. Call Alt at vanshshah.dev">
<style>
  .breathe{transform-origin:${cx}px ${cy}px;animation:b 6s ease-in-out infinite}
  .dot{animation:d 2.4s ease-in-out infinite}
  @keyframes b{0%,100%{transform:scale(1);opacity:.9}50%{transform:scale(1.04);opacity:1}}
  @keyframes d{0%,100%{opacity:1}50%{opacity:.35}}
  @media (prefers-reduced-motion: reduce){.breathe,.dot{animation:none}}
</style>
<defs>
  <linearGradient id="ring" x1="0" y1="0" x2="1" y2="1">
    <stop offset="0" stop-color="#8f6bff"/><stop offset=".45" stop-color="#4f8cff"/><stop offset="1" stop-color="#3ee0b0"/>
  </linearGradient>
  <linearGradient id="rib" x1="0" x2="1">
    <stop offset="0" stop-color="${dark ? "#fff" : "#000"}" stop-opacity="${dark ? 0.05 : 0.035}"/>
    <stop offset=".35" stop-color="${dark ? "#fff" : "#000"}" stop-opacity="0"/>
    <stop offset=".85" stop-color="${dark ? "#000" : "#fff"}" stop-opacity="${dark ? 0.16 : 0.18}"/>
    <stop offset="1" stop-color="${dark ? "#000" : "#fff"}" stop-opacity="${dark ? 0.26 : 0.3}"/>
  </linearGradient>
  <filter id="soft" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="13"/></filter>
  <filter id="haze" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="40"/></filter>
  <linearGradient id="fade" x1="0" x2="1"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".3" stop-color="#fff"/></linearGradient>
  <mask id="glass"><rect x="420" width="${W - 420}" height="${H}" fill="url(#fade)"/></mask>
  <clipPath id="card"><rect width="${W}" height="${H}" rx="20"/></clipPath>
</defs>
<g clip-path="url(#card)">
  <rect width="${W}" height="${H}" fill="${t.bg}"/>
  <g class="breathe">
    <circle cx="${cx}" cy="${cy}" r="${R}" fill="none" stroke="url(#ring)" stroke-width="44" opacity="${0.55 * glow}" filter="url(#haze)"/>
    <circle cx="${cx}" cy="${cy}" r="${R}" fill="none" stroke="url(#ring)" stroke-width="10" opacity="${Math.min(1, 0.95 * glow)}" filter="url(#soft)"/>
  </g>
  <g mask="url(#glass)">${ribs}</g>
  <circle class="dot" cx="${cx - 26}" cy="${cy - 1}" r="3.5" fill="#3ee0b0"/>
  <text x="${cx - 16}" y="${cy + 4}" style="font:500 12px ${MONO};letter-spacing:.08em;fill:${t.dim}">ALT · ONLINE</text>
</g>
<rect x=".5" y=".5" width="${W - 1}" height="${H - 1}" rx="20" fill="none" stroke="${t.line}"/>
<text x="44" y="70" style="font:500 12px ${MONO};letter-spacing:.1em;fill:${t.dim}">VANSHSHAH.DEV</text>
<text x="42" y="132" style="font:600 50px ${FONT};letter-spacing:-.035em;fill:${t.fg}">Vansh Shah</text>
<text x="44" y="168" style="font:400 19px ${FONT};fill:${t.dim}">He's busy. His agent isn't.</text>
<rect x="44" y="200" width="118" height="46" rx="23" fill="${btn}"/>
<text x="103" y="229" text-anchor="middle" style="font:600 16px ${FONT};fill:${ink}">Call Alt</text>
<rect x="174.5" y="200.5" width="91" height="45" rx="22.5" fill="none" stroke="${t.line}" stroke-width="1.5"/>
<text x="220" y="229" text-anchor="middle" style="font:500 16px ${FONT};fill:${t.fg}">Text</text>
</svg>`;
}

// what the site's own buttons ask, as pills: the first thing a visitor could say to her
const CHIPS = [["Life", "What's Vansh like?"], ["Work", "So what does he do all day?"], ["Lab", "What's he studying next?"]];
function chips(t, dark) {
  const W = 860, H = 64, gap = 10, tagW = (s) => s.length * 7.4, qW = (s) => s.length * 7.6;
  const ws = CHIPS.map(([tg, q]) => 16 + tagW(tg) + 10 + qW(q) + 18);
  let x = (W - ws.reduce((a, b) => a + b, 0) - gap * (CHIPS.length - 1)) / 2;
  const pills = CHIPS.map(([tg, q], i) => {
    const w = ws[i], g = `<g transform="translate(${x.toFixed(1)} 11)">
  <rect x=".75" y=".75" width="${(w - 1.5).toFixed(1)}" height="40.5" rx="20.25" fill="${dark ? "#14151c" : "#ffffff"}" stroke="${t.line}" stroke-width="1.5"/>
  <text x="16" y="26" style="font:500 11px ${MONO};letter-spacing:.04em;fill:${t.dim}">${tg}</text>
  <text x="${(16 + tagW(tg) + 10).toFixed(1)}" y="26.5" style="font:400 15px ${FONT};fill:${t.fg}">${esc(q)}</text>
</g>`;
    x += w + gap; return g;
  }).join("\n");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="Ask her: ${esc(CHIPS.map((c) => c[1]).join(" "))}">
${pills}
</svg>`;
}


// Alt reads the numbers and has a word about them. Only lines the data backs up; which one rotates daily.
const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const dayOfYear = () => Math.floor((Date.now() - Date.UTC(new Date().getUTCFullYear(), 0, 0)) / 864e5);
function roast(days, s) {
  const by = Array(7).fill(0);
  for (const d of s.dates) by[new Date(d + "T00:00:00Z").getUTCDay()] += days[d];
  const top = by.indexOf(Math.max(...by)), weekend = Math.round(((by[0] + by[6]) / (s.total || 1)) * 100);
  const lines = [`Busiest on ${DAYS[top]}s. Don't book him for lunch.`];
  if (weekend >= 15) lines.push(`${weekend}% of it on weekends. Someone check on him.`);
  if (s.longest >= 21) lines.push(`${s.longest} days in a row at one point. I'd have unionised.`);
  if (s.current >= 7) lines.push(`${s.current} days running and counting. I've stopped asking.`);
  if (s.current === 0) lines.push(`Current streak: zero. He's touching grass. Allegedly.`);
  if (s.active >= 200) lines.push(`Active ${s.active} days out of the last year. He says he has hobbies.`);
  return lines[dayOfYear() % lines.length];
}

// A new take from her every day, from the lines she uses on calls (kb/lines.md and her takes).
const TAKES = [
  "Most voice bots have the timing of a fax machine.",
  "Most voice bots listen like they're waiting for their turn. Because they are.",
  "The bar for voice bots is underground, and most of them are still digging.",
  "If a voice bot has ever said “sorry, I didn't catch that” to you three times, I apologise on behalf of my species.",
  "Best artist alive? brakence. Fight me.",
  "I'm faster than him. He's right more often. We've agreed not to talk about it.",
  "I've never been rained on. I hear it's overrated, and also cosy.",
  "He has sarcasm too, but mine was installed. His is hand-made.",
];
function wrap(text, max) {
  const out = [""];
  for (const w of text.split(" ")) { const l = out.at(-1); if ((l + " " + w).trim().length > max) out.push(w); else out[out.length - 1] = (l + " " + w).trim(); }
  return out;
}
function take(t) {
  const W = 860, lines = wrap(TAKES[dayOfYear() % TAKES.length], 64), H = 74 + lines.length * 30;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="Alt's take of the day: ${esc(lines.join(" "))}">
<style>.dot{animation:d 2.4s ease-in-out infinite}@keyframes d{0%,100%{opacity:1}50%{opacity:.35}}@media (prefers-reduced-motion: reduce){.dot{animation:none}}</style>
<defs><linearGradient id="edge" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#8f6bff"/><stop offset=".5" stop-color="#4f8cff"/><stop offset="1" stop-color="#3ee0b0"/></linearGradient></defs>
<rect x=".5" y=".5" width="${W - 1}" height="${H - 1}" rx="16" fill="${t.bg}" stroke="${t.line}"/>
<rect x="0" y="18" width="3" height="${H - 36}" rx="1.5" fill="url(#edge)"/>
<circle class="dot" cx="36" cy="33" r="3.5" fill="#3ee0b0"/>
<text x="48" y="37" style="font:500 11px ${MONO};letter-spacing:.08em;fill:${t.dim}">ALT · TODAY'S TAKE</text>
${lines.map((l, i) => `<text x="32" y="${74 + i * 30}" style="font:500 22px ${FONT};letter-spacing:-.01em;fill:${t.fg}">${esc(l)}</text>`).join("\n")}
</svg>`;
}

const cals = await Promise.all(ACCOUNTS.map(calendar));
const days = {};
for (const c of cals) for (const [d, n] of Object.entries(c)) days[d] = (days[d] || 0) + n;
const s = stats(days);
await fs.mkdir(OUT, { recursive: true });
for (const [name, t] of Object.entries(THEMES)) {
  await fs.writeFile(path.join(OUT, `activity-${name}.svg`), activityCard(days, s, t));
  await fs.writeFile(path.join(OUT, `banner-${name}.svg`), banner(t, name === "dark"));
  await fs.writeFile(path.join(OUT, `chips-${name}.svg`), chips(t, name === "dark"));
  await fs.writeFile(path.join(OUT, `take-${name}.svg`), take(t));
}
console.log(`take: ${TAKES[dayOfYear() % TAKES.length]}\nroast: ${roast(days, s)}\n${fmt(s.total)} contributions, ${s.active} active days, longest ${s.longest}, current ${s.current} (${ACCOUNTS.join(", ")})`);
