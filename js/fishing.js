// Fishing outlook. Every point is explained in the app: five factors, fixed weights, no
// hidden inputs. Factors without data are left out and the rest are re-weighted.
import {sunTimes, moonTimes} from './astro.js';
export const WEIGHTS = {tide: 35, light: 25, moon: 20, wind: 12, pressure: 8};
export const FACTOR = {tide: 'Moving water', light: 'Low light', moon: 'Moon position', wind: 'Wind', pressure: 'Pressure'};
const SLOT = 15 * 6e4, HR = 36e5, clamp = x => Math.max(0, Math.min(1, x));
export const label = n => n >= 75 ? 'Excellent' : n >= 60 ? 'Good' : n >= 45 ? 'Fair' : 'Slow';

const at = (hours, t) => {       // linear interpolation in hourly weather, null outside it
  if (!hours?.length) return null;
  const i = Math.floor((t - hours[0].t) / HR), a = hours[i], b = hours[i + 1];
  if (!a || !b) return null;
  const f = (t - a.t) / HR, mix = k => a[k] == null || b[k] == null ? null : a[k] + (b[k] - a[k]) * f;
  return {wind: mix('wind'), pressure: mix('pressure')};
};

export function outlook({tide, from, to, lat, lng, hours}) {
  const sun = sunTimes(from - 2 * HR, to + 2 * HR, lat, lng), moon = moonTimes(from - 2 * HR, to + 2 * HR, lat, lng);
  const rate = t => { const a = tide.height(t - 9e5), b = tide.height(t + 9e5); return a == null || b == null ? null : (b - a) * 2; };   // ft per hour
  const ts = []; for (let t = from; t < to; t += SLOT) ts.push(t);
  const rates = ts.map(rate), peak = Math.max(...rates.map(r => Math.abs(r ?? 0)));
  const slots = ts.map((t, i) => {
    const f = {}, why = {}, r = rates[i];
    if (r != null && peak > 0) {
      f.tide = Math.abs(r) / peak * clamp(peak / .4);       // small tides move little water
      why.tide = f.tide < .25 ? 'near slack water' : `${r > 0 ? 'rising' : 'falling'} ${Math.abs(r).toFixed(1)} ft per hour`;
    }
    const edges = [['sunrise', sun.rise], ['sunset', sun.set]].filter(e => e[1]).map(([n, x]) => [n, Math.abs(t - x)]).sort((a, b) => a[1] - b[1]);
    if (edges.length) { const d = edges[0][1]; f.light = clamp(1 - (d - .75 * HR) / (1.25 * HR)); why.light = f.light > 0 ? `around ${edges[0][0]}` : 'not near sunrise or sunset'; }
    let best = 0, what = 'no major or minor period';
    for (const m of moon) { const span = m.major ? HR : HR / 2, v = (m.major ? 1 : .6) * clamp(1 - (Math.abs(t - m.t) - span) / HR); if (v > best) { best = v; what = m.what; } }
    f.moon = best; why.moon = what;
    const w = at(hours, t), w3 = at(hours, t - 3 * HR);
    if (w?.wind != null) { f.wind = clamp(1 - (w.wind - 10) / 15); why.wind = `${Math.round(w.wind)} mph`; }
    if (w?.pressure != null && w3?.pressure != null) {
      const d = w.pressure - w3.pressure;
      f.pressure = d <= -.5 ? clamp(1 - (-d - 3) / 4) : d < 1 ? .6 : .3;
      why.pressure = d <= -.5 ? `falling ${(-d).toFixed(1)} hPa in 3 hr` : d < 1 ? 'steady' : `rising ${d.toFixed(1)} hPa in 3 hr`;
    }
    let sum = 0, tot = 0; for (const k in f) { sum += f[k] * WEIGHTS[k]; tot += WEIGHTS[k]; }
    return {t, score: tot ? Math.round(sum / tot * 100) : 0, f, why};
  });
  // recommended windows: the best moments, widened while the score stays close to the peak
  const used = new Set(), wins = [];
  for (const i of slots.map((_, i) => i).sort((a, b) => slots[b].score - slots[a].score)) {
    if (wins.length === 3 || slots[i].score < 45) break;
    if (used.has(i)) continue;
    let a = i, b = i; const ok = j => slots[j] && !used.has(j) && slots[j].score >= slots[i].score - 12 && b - a < 11;
    for (let grew = true; grew;) { grew = false; if (ok(b + 1)) { b++; grew = true; } if (ok(a - 1)) { a--; grew = true; } }
    for (let j = a - 4; j <= b + 4; j++) used.add(j);
    if (b - a >= 2) wins.push({from: slots[a].t, to: slots[b].t + SLOT, score: slots[i].score, f: slots[i].f, why: slots[i].why});
  }
  const top = slots.map(x => x.score).sort((a, b) => b - a).slice(0, 8), score = Math.round(top.reduce((a, b) => a + b, 0) / (top.length || 1));
  const best = wins[0]; if (best) best.best = true;
  return {slots, wins: wins.sort((a, b) => a.from - b.from), score, label: label(score), missing: Object.keys(WEIGHTS).filter(k => !slots.some(x => k in x.f)), sun, moon};
}
