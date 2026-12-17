// Progress tracking: weight units, the weight chart, side-effect and injection-site summaries, and the share picture.
const KG_LB = 2.20462;
export const UNITS = { kg: "kg", st: "st & lb", lb: "lb" };
let unit = "kg";
try { const u = localStorage.getItem("mounjovy-unit"); if (UNITS[u]) unit = u; } catch (e) {}
export const getUnit = () => unit;
export const setUnit = u => { if (UNITS[u]) { unit = u; try { localStorage.setItem("mounjovy-unit", u); } catch (e) {} } };

const r1 = n => Math.round(n * 10) / 10;
const stones = lb => { const st = Math.floor(lb / 14); return `${st} st ${r1(lb - st * 14)} lb`; };
const day = t => new Date(t).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
const esc = s => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

// A weight, in the member's chosen unit.
export const wt = kg => unit === "kg" ? r1(kg).toFixed(1) + " kg" : unit === "lb" ? r1(kg * KG_LB).toFixed(1) + " lb" : stones(r1(kg * KG_LB));
// A change in weight, without a sign.
export const diff = kg => {
  const a = Math.abs(kg);
  if (unit === "kg") return r1(a).toFixed(1) + " kg";
  const lb = r1(a * KG_LB);
  return unit === "lb" || lb < 14 ? lb.toFixed(1) + " lb" : stones(lb);
};
export const signed = kg => (r1(kg) < 0 ? "−" : r1(kg) > 0 ? "+" : "") + diff(kg);
// What the member typed, in kilograms. b is the pounds box when the unit is stones and pounds.
export const toKg = (a, b) => r1(unit === "kg" ? a : unit === "lb" ? a / KG_LB : (a * 14 + (b || 0)) / KG_LB);

// Weights oldest first, with the headline numbers.
export function stats(checkins) {
  const w = checkins.filter(c => c.weight_kg != null).map(c => ({ t: +new Date(c.noted_at), kg: +c.weight_kg }))
    .filter(p => isFinite(p.t) && isFinite(p.kg)).sort((a, b) => a.t - b.t);
  if (!w.length) return { w };
  const first = w[0], last = w[w.length - 1], change = last.kg - first.kg, days = (last.t - first.t) / 864e5;
  return { w, first, last, change, pct: change / first.kg * 100, weeks: days / 7, perWeek: days >= 7 ? change / (days / 7) : null };
}

const asc = logs => logs.map(l => ({ t: +new Date(l.taken_at), dose: l.dose, site: l.site })).sort((a, b) => a.t - b.t);
// The dose someone was on at a given time, from their injection log.
const doseAt = (L, t) => { let d = null; for (const l of L) { if (l.t <= t) d = l.dose; else break; } return d; };
// The first injection and every change of dose after it.
const doseSteps = L => L.filter((l, i) => i === 0 || l.dose !== L[i - 1].dose);

// The injection site that comes next in the rotation, and when each site was last used.
export function rotation(logs, sites) {
  const L = asc(logs), last = L[L.length - 1], i = last ? sites.indexOf(last.site) : -1;
  return {
    next: sites[(i + 1) % sites.length],
    sites: sites.map(s => { const used = L.filter(l => l.site === s); return { name: s, count: used.length, last: used.length ? used[used.length - 1].t : null }; })
  };
}

// How often each side effect was logged while on each dose.
export function effectsByDose(checkins, logs, fallbackDose) {
  const L = asc(logs), out = {};
  for (const c of checkins) {
    if (!c.effects || !c.effects.length) continue;
    const d = doseAt(L, +new Date(c.noted_at)) || (L[0] && L[0].dose) || fallbackDose, row = out[d] = out[d] || {};
    for (const e of c.effects) row[e] = (row[e] || 0) + 1;
  }
  return out;
}

// Axis steps that land on round numbers. In stones the axis counts in pounds and labels in stones.
function axis(min, max) {
  const steps = unit === "kg" ? [0.5, 1, 2, 5, 10, 20, 50] : unit === "lb" ? [1, 2, 5, 10, 20, 50, 100] : [1, 2, 7, 14, 28, 56];
  const span = Math.max(max - min, steps[0]), step = steps.find(s => span / s <= 4) || steps[steps.length - 1];
  let lo = Math.floor(min / step) * step, hi = Math.ceil(max / step) * step;
  if (hi === lo) hi = lo + step;
  const ticks = []; for (let v = lo; v <= hi + 1e-9; v += step) ticks.push(r1(v));
  const label = v => unit === "st" ? Math.floor(v / 14) + " st" + (v % 14 ? " " + r1(v % 14) : "") : String(v);
  return { lo, hi, ticks, label };
}

const inUnit = kg => unit === "kg" ? kg : kg * KG_LB;

// The weight chart: one line, a marker at each change of dose, the latest value named at the end.
// Returns the picture and the points, so the page can show a readout under the finger.
export const CW = 340, CH = 214;
export function chart(w, logs) {
  const m = { l: unit === "st" ? 50 : 34, r: 14, t: 28, b: 24 }, L = asc(logs);
  let t0 = w[0].t, t1 = w[w.length - 1].t; if (t1 === t0) { t0 -= 3.5 * 864e5; t1 += 3.5 * 864e5; }
  const vals = w.map(p => inUnit(p.kg)), ax = axis(Math.min(...vals), Math.max(...vals));
  const X = t => m.l + (t - t0) / (t1 - t0) * (CW - m.l - m.r), Y = v => m.t + (ax.hi - v) / (ax.hi - ax.lo) * (CH - m.t - m.b);
  const pts = w.map(p => ({ x: X(p.t), y: Y(inUnit(p.kg)), t: p.t, kg: p.kg, dose: doseAt(L, p.t) }));
  const path = pts.map((p, i) => (i ? "L" : "M") + p.x.toFixed(1) + " " + p.y.toFixed(1)).join(""), end = pts[pts.length - 1], base = CH - m.b;
  // The end label sits clear above whatever stretch of line runs underneath it.
  const labW = unit === "st" ? 78 : 52, near = pts.filter(p => p.x >= end.x - labW), before = pts[pts.length - near.length - 1];
  if (before) { const a = near[0], f = (end.x - labW - before.x) / (a.x - before.x || 1); near.push({ y: before.y + (a.y - before.y) * f }); }
  const labY = Math.max(m.t + 6, Math.min(...near.map(p => p.y)) - 10);
  let lastLab = -99;
  const doses = doseSteps(L).filter(s => s.t >= t0 && s.t <= t1).map(s => {
    const x = X(s.t), show = x - lastLab >= 40; if (show) lastLab = x;
    return `<line class="c-dose" x1="${x.toFixed(1)}" x2="${x.toFixed(1)}" y1="${m.t - 4}" y2="${base}"/>` +
      (show ? `<text class="c-txt" x="${x.toFixed(1)}" y="${m.t - 9}" text-anchor="${x > CW - 40 ? "end" : x < m.l + 16 ? "start" : "middle"}">${esc(s.dose)}</text>` : "");
  }).join("");
  const svg = `<svg viewBox="0 0 ${CW} ${CH}" role="img" tabindex="0" aria-label="Weight from ${day(w[0].t)} to ${day(end.t)}: ${wt(w[0].kg)} to ${wt(end.kg)}. Use the left and right arrow keys to read each entry.">
    ${ax.ticks.map(v => `<line class="c-grid" x1="${m.l}" x2="${CW - m.r}" y1="${Y(v).toFixed(1)}" y2="${Y(v).toFixed(1)}"/><text class="c-txt" x="${m.l - 7}" y="${(Y(v) + 3.5).toFixed(1)}" text-anchor="end">${ax.label(v)}</text>`).join("")}
    <text class="c-txt" x="${m.l}" y="${CH - 6}">${day(w[0].t)}</text>${w.length > 1 ? `<text class="c-txt" x="${CW - m.r}" y="${CH - 6}" text-anchor="end">${day(end.t)}</text>` : ""}
    ${doses}
    ${pts.length > 1 ? `<path class="c-area" d="${path}L${end.x.toFixed(1)} ${base}L${pts[0].x.toFixed(1)} ${base}Z"/><path class="c-line" d="${path}"/>` : ""}
    <line class="c-cross" id="cCross" y1="${m.t - 4}" y2="${base}" hidden/>
    <circle class="c-dot" cx="${end.x.toFixed(1)}" cy="${end.y.toFixed(1)}" r="5"/>
    <circle class="c-dot" id="cDot" r="5" hidden/>
    <text class="c-end" x="${(pts.length > 1 ? end.x + 6 : end.x).toFixed(1)}" y="${labY.toFixed(1)}" text-anchor="${pts.length > 1 ? "end" : "middle"}">${wt(end.kg)}</text>
  </svg>`;
  return { svg, pts };
}

// The share picture: weight lost and the shape of the line, with no weights, name or medicine on it.
export async function card(st, logs) {
  const W = 1080, H = 1350, c = document.createElement("canvas"); c.width = W; c.height = H;
  const g = c.getContext("2d"), F = (w, px, fam) => `${w} ${px}px ${fam}, system-ui, sans-serif`;
  try { await Promise.all([document.fonts.load(F(700, 150, "Sora")), document.fonts.load(F(500, 40, "Inter"))]); } catch (e) {}
  const bg = g.createLinearGradient(0, 0, W, H); bg.addColorStop(0, "#0c6b6a"); bg.addColorStop(1, "#093847");
  g.fillStyle = bg; g.fillRect(0, 0, W, H);
  const glow = (x, y, r, col) => { const q = g.createRadialGradient(x, y, 0, x, y, r); q.addColorStop(0, col); q.addColorStop(1, "rgba(0,0,0,0)"); g.fillStyle = q; g.fillRect(x - r, y - r, r * 2, r * 2); };
  glow(W - 80, 60, 520, "rgba(94,230,200,.42)"); glow(60, H - 40, 460, "rgba(255,196,107,.26)");
  g.textBaseline = "alphabetic"; g.fillStyle = "#fff"; g.font = F(700, 58, "Sora"); g.fillText("Mounjovy", 84, 142);
  const lost = st.change < 0, wks = Math.max(1, Math.round(st.weeks));
  g.fillStyle = "rgba(255,255,255,.74)"; g.font = F(500, 40, "Inter"); g.fillText(lost ? "MY PROGRESS" : "MY JOURNEY", 84, 300);
  g.fillStyle = "#fff"; g.font = F(700, 150, "Sora");
  const head = lost ? diff(st.change) : wks + (wks === 1 ? " week" : " weeks");
  while (g.measureText(head).width > W - 168) g.font = F(700, parseInt(g.font.match(/(\d+)px/)[1], 10) - 8, "Sora");
  g.fillText(head, 84, 460);
  g.fillStyle = "rgba(255,255,255,.86)"; g.font = F(500, 46, "Inter");
  g.fillText(lost ? `lost in ${wks} ${wks === 1 ? "week" : "weeks"} · ${Math.abs(st.pct).toFixed(1)}% of my start weight` : "tracked so far", 84, 540);
  // Chart area
  const x0 = 84, x1 = W - 84, y0 = 690, y1 = 1090, w = st.w, L = asc(logs);
  const t0 = w[0].t, t1 = w[w.length - 1].t, ks = w.map(p => p.kg), lo = Math.min(...ks), hi = Math.max(...ks);
  const X = t => x0 + (t - t0) / (t1 - t0 || 1) * (x1 - x0), Y = k => y0 + (hi - k) / (hi - lo || 1) * (y1 - y0);
  g.font = F(600, 34, "Inter"); g.textAlign = "center"; let lastLab = -999;
  for (const s of doseSteps(L)) {
    if (s.t < t0 || s.t > t1) continue;
    const x = X(s.t);
    g.strokeStyle = "rgba(255,255,255,.4)"; g.lineWidth = 3; g.setLineDash([14, 10]); g.beginPath(); g.moveTo(x, y0 - 24); g.lineTo(x, y1 + 30); g.stroke(); g.setLineDash([]);
    if (x - lastLab > 150) { g.fillStyle = "rgba(255,255,255,.86)"; g.textAlign = x > x1 - 80 ? "right" : x < x0 + 80 ? "left" : "center"; g.fillText(s.dose, x, y0 - 44); lastLab = x; }
  }
  g.textAlign = "left";
  g.beginPath(); w.forEach((p, i) => i ? g.lineTo(X(p.t), Y(p.kg)) : g.moveTo(X(p.t), Y(p.kg)));
  g.strokeStyle = "#5ee6c8"; g.lineWidth = 9; g.lineJoin = g.lineCap = "round"; g.stroke();
  g.lineTo(x1, y1 + 30); g.lineTo(x0, y1 + 30); g.closePath();
  const wash = g.createLinearGradient(0, y0, 0, y1 + 30); wash.addColorStop(0, "rgba(94,230,200,.28)"); wash.addColorStop(1, "rgba(94,230,200,0)"); g.fillStyle = wash; g.fill();
  const e = w[w.length - 1]; g.beginPath(); g.arc(X(e.t), Y(e.kg), 17, 0, 7); g.fillStyle = "#fff"; g.fill();
  g.fillStyle = "rgba(255,255,255,.74)"; g.font = F(500, 34, "Inter"); g.fillText(day(t0), x0, y1 + 80); g.textAlign = "right"; g.fillText(day(t1), x1, y1 + 80);
  g.textAlign = "left"; g.fillStyle = "#fff"; g.font = F(600, 38, "Inter"); g.fillText("Tracked with Mounjovy", 84, H - 84);
  g.textAlign = "right"; g.fillStyle = "rgba(255,255,255,.74)"; g.font = F(500, 38, "Inter"); g.fillText("mounjovy.com", W - 84, H - 84);
  return new Promise(res => c.toBlob(res, "image/png"));
}
