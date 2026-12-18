// Tide maths on real UTC times. Local clock offsets come from NOAA with every event, so
// daylight-saving changes inside a week are handled.
export const DAY = 864e5, MIN = 6e4;
const pad = n => String(n).padStart(2, '0');
export const ymd = d => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
export const parseYmd = x => Date.parse(x + 'T00:00:00Z');
export const addDays = (x, n) => ymd(new Date(parseYmd(x) + n * DAY));
export const noaaTime = t => Date.parse(t.replace(' ', 'T') + ':00Z');

// Give each UTC event its local offset by finding the same event in NOAA's local-time list.
export function pairOffsets(gmt, local) {
  const votes = new Map(), cand = gmt.map(g => local.filter(l => l.v === g.v && l.type === g.type).map(l => noaaTime(l.t) - noaaTime(g.t))
    .filter(d => d >= -12 * 36e5 && d <= 14 * 36e5 && d % (15 * MIN) === 0));
  for (const c of cand) for (const d of c) votes.set(d, (votes.get(d) || 0) + 1);
  const off = cand.map(c => c.length ? c.reduce((a, b) => votes.get(b) > votes.get(a) ? b : a) : null);
  if (off.every(o => o == null)) throw new Error('time zone lookup failed');
  return gmt.map((g, i) => {
    let o = off[i];
    for (let k = 1; o == null; k++) o = off[i - k] ?? off[i + k] ?? null;
    return {t: noaaTime(g.t), v: +g.v, H: g.type === 'H', off: o};
  });
}

export class Tide {
  // events: [{t, v, H, off}]; curves: [{t0, step, v: [feet]}] for stations with a full NOAA curve
  constructor(events, curves = []) {
    this.ev = [...new Map(events.map(e => [e.t, e])).values()].sort((a, b) => a.t - b.t);
    this.curves = curves.filter(Boolean);
  }
  // Is the whole day between known tides?
  covers(d) { return this.ev.length > 1 && this.ev[0].t <= this.start(d) && this.ev.at(-1).t >= this.start(addDays(d, 1)); }
  // Offsets change at 2 AM; an event's offset is right at the event, so a change between
  // two events is placed at the first 2 AM (local) after the earlier one.
  off(t) {
    const e = this.ev; let i = e.findIndex(x => x.t > t);
    if (i < 0) return e.at(-1).off;
    if (i === 0) return e[0].off;
    const a = e[i - 1], b = e[i];
    if (a.off === b.off) return a.off;
    let at = Math.floor((a.t + a.off) / DAY) * DAY + 2 * 36e5 - a.off;
    if (at <= a.t) at += DAY;
    return t >= at ? b.off : a.off;
  }
  local(t) { return new Date(t + this.off(t)); }
  date(t) { return ymd(this.local(t)); }
  start(d) { const w = parseYmd(d); let t = w - this.off(w); t = w - this.off(t); return t; }
  height(t) {
    for (const c of this.curves) {
      const x = (t - c.t0) / c.step, i = Math.floor(x);
      if (x < 0 || i >= c.v.length - 1) continue;
      const f = x - i, p1 = c.v[i], p2 = c.v[i + 1], p0 = c.v[i - 1] ?? 2 * p1 - p2, p3 = c.v[i + 2] ?? 2 * p2 - p1;
      return p1 + .5 * f * (p2 - p0 + f * (2 * p0 - 5 * p1 + 4 * p2 - p3 + f * (3 * (p1 - p2) + p3 - p0)));
    }
    const i = this.ev.findIndex(e => e.t >= t);
    if (i < 1) return i === 0 && this.ev[0].t === t ? this.ev[0].v : null;
    const a = this.ev[i - 1], b = this.ev[i];
    return a.v + (b.v - a.v) * (1 - Math.cos(Math.PI * (t - a.t) / (b.t - a.t))) / 2;
  }
  estimated(t) { return !this.curves.some(c => t >= c.t0 && t < c.t0 + (c.v.length - 1) * c.step); }
  between(a, b) { return this.ev.filter(e => e.t >= a && e.t < b); }
  next(t) { return this.ev.find(e => e.t > t) || null; }
}
