// Sun and moon positions, calculated on the device. Low-precision Astronomical Almanac
// series: about 0.01° for the sun and 0.3° for the moon, so a minute or two on rise and set.
const R = Math.PI / 180, DAY = 864e5;
const norm = d => ((d % 360) + 360) % 360;
const half = d => norm(d + 180) - 180;             // -180..180
const cent = ms => (ms / DAY + 2440587.5 - 2451545) / 36525;
const s = d => Math.sin(d * R), c = d => Math.cos(d * R);

export function sunLon(ms) {
  const n = cent(ms) * 36525, g = 357.528 + .9856003 * n;
  return norm(280.46 + .9856474 * n + 1.915 * s(g) + .02 * s(2 * g));
}
export function moonEcl(ms) {
  const T = cent(ms);
  return {
    lon: norm(218.32 + 481267.8813 * T + 6.29 * s(134.9 + 477198.85 * T) - 1.27 * s(259.2 - 413335.38 * T) + .66 * s(235.7 + 890534.23 * T)
      + .21 * s(269.9 + 954397.7 * T) - .19 * s(357.5 + 35999.05 * T) - .11 * s(186.6 + 966404.05 * T)),
    lat: 5.13 * s(93.3 + 483202.03 * T) + .28 * s(228.2 + 960400.87 * T) - .28 * s(318.3 + 6003.18 * T) - .17 * s(217.6 - 407332.2 * T),
    par: .9508 + .0518 * c(134.9 + 477198.85 * T) + .0095 * c(259.2 - 413335.38 * T) + .0078 * c(235.7 + 890534.23 * T) + .0028 * c(269.9 + 954397.7 * T)
  };
}
// altitude and hour angle in degrees from ecliptic coordinates
function horizon(ms, lon, lat, gLat, gLng) {
  const n = cent(ms) * 36525, e = 23.439 - 4e-7 * n;
  const x = c(lat) * c(lon), y = c(e) * c(lat) * s(lon) - s(e) * s(lat), z = s(e) * c(lat) * s(lon) + c(e) * s(lat);
  const ha = half(280.46062 + 360.98564737 * n + gLng - Math.atan2(y, x) / R), dec = Math.asin(z) / R;
  return {alt: Math.asin(s(gLat) * s(dec) + c(gLat) * c(dec) * c(ha)) / R, ha};
}
export const sunPos = (ms, lat, lng) => horizon(ms, sunLon(ms), 0, lat, lng);
export function moonPos(ms, lat, lng) {
  const m = moonEcl(ms), h = horizon(ms, m.lon, m.lat, lat, lng);
  return {...h, over: h.alt - (.7275 * m.par - .5667)};   // over > 0 means risen
}

// times in [a, b) where f changes sign, refined by bisection
function crossings(f, a, b, step = 6e5) {
  const out = [];
  let t0 = a, v0 = f(a);
  for (let t = a + step; t0 < b; t += step) {
    const v = f(t);
    if (v0 * v <= 0 && v0 !== v && Math.abs(v - v0) < 90) {
      let lo = t0, hi = t, vl = v0;
      for (let i = 0; i < 16; i++) { const m = (lo + hi) / 2, vm = f(m); if (vl * vm <= 0) hi = m; else { lo = m; vl = vm; } }
      if (hi < b) out.push({t: hi, up: v > v0});
    }
    t0 = t; v0 = v;
  }
  return out;
}
export function sunTimes(a, b, lat, lng) {
  const at = alt => crossings(t => sunPos(t, lat, lng).alt - alt, a, b);
  const day = at(-.833), civil = at(-6), pick = (l, up) => l.find(x => x.up === up)?.t ?? null;
  return {rise: pick(day, true), set: pick(day, false), dawn: pick(civil, true), dusk: pick(civil, false)};
}
export function moonTimes(a, b, lat, lng) {
  const edge = crossings(t => moonPos(t, lat, lng).over, a, b);
  const over = crossings(t => moonPos(t, lat, lng).ha, a, b), under = crossings(t => half(moonPos(t, lat, lng).ha + 180), a, b);
  return [...edge.map(x => ({t: x.t, major: false, what: x.up ? 'moonrise' : 'moonset'})),
    ...over.map(x => ({t: x.t, major: true, what: 'moon overhead'})), ...under.map(x => ({t: x.t, major: true, what: 'moon underfoot'}))].sort((x, y) => x.t - y.t);
}

/* ---------- phase ---------- */
const elong = ms => norm(moonEcl(ms).lon - sunLon(ms));
export function nextPhase(ms, deg) {       // 0 new, 90 first quarter, 180 full, 270 last quarter
  let t = ms + norm(deg - elong(ms)) / 360 * 29.530588853 * DAY;
  for (let i = 0; i < 8; i++) t -= half(elong(t) - deg) / 360 * 29.530588853 * DAY;
  return t < ms ? nextPhase(ms + 2 * DAY, deg) : t;
}
export function moonPhase(ms) {
  const e = elong(ms), p = e / 360, m = moonEcl(ms);
  const lit = (1 - Math.cos(Math.acos(Math.max(-1, Math.min(1, c(m.lat) * c(e)))))) / 2;
  // the four main phases are moments; name them within half a day, like a printed calendar
  const names = ['New moon', 'First quarter', 'Full moon', 'Last quarter'], between = ['Waxing crescent', 'Waxing gibbous', 'Waning gibbous', 'Waning crescent'];
  const q = Math.round(e / 90) % 4, near = Math.abs(half(e - q * 90)) < 6.1;
  return {p, lit, name: near ? names[q] : between[Math.floor(e / 90) % 4], full: nextPhase(ms, 180), fresh: nextPhase(ms, 0)};
}
