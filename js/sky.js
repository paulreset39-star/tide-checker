// Background colours follow the sun's real height at the spot.
import {sunPos} from './astro.js';
// [sun altitude, top, middle, bottom]: every stop keeps white text readable
const STOPS = [[-18, '#040b22', '#0a1f47', '#08364a'], [-7, '#0f1b4c', '#2b3a78', '#13516b'], [-1, '#27407f', '#9a4a5f', '#175a72'], [5, '#235c9c', '#8a5a55', '#116a78'], [14, '#165a9f', '#1a6a9c', '#0b6b7b'], [35, '#0f58a3', '#1468a3', '#08697d']];
const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
export function skyColors(alt) {
  let i = STOPS.findIndex(s => s[0] > alt); if (i < 0) i = STOPS.length; 
  const a = STOPS[Math.max(0, i - 1)], b = STOPS[Math.min(STOPS.length - 1, i)], f = a === b ? 0 : (alt - a[0]) / (b[0] - a[0]);
  return [1, 2, 3].map(k => { const x = rgb(a[k]), y = rgb(b[k]); return `rgb(${x.map((v, j) => Math.round(v + (y[j] - v) * f)).join(',')})`; });
}
export function setSky(ms, lat, lng) {
  const alt = sunPos(ms, lat, lng).alt, c = skyColors(alt), root = document.documentElement.style;
  c.forEach((v, i) => root.setProperty('--s' + (i + 1), v));
  document.getElementById('stars').style.opacity = Math.max(0, Math.min(.8, (-alt - 6) / 10));
  document.getElementById('theme').content = c[0];
}
