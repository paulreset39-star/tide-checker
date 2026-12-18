// The interactive tide chart.
const HR = 36e5;
export function drawChart(svg, {tide, a, b, now, sun, wins, fmt, scrub}) {
  const W = svg.clientWidth || 340, H = 230, pl = 24, pr = 8, pt = 40, pb = 24, esc = x => String(x).replace(/[&<>]/g, '');
  const pts = []; for (let t = a; t <= b; t += 9e5) { const v = tide.height(t); if (v != null) pts.push([t, v]); }
  const ev = tide.between(a, b); for (const e of ev) pts.push([e.t, e.v]); pts.sort((x, y) => x[0] - y[0]);
  if (pts.length < 2) { svg.innerHTML = ''; return null; }
  const vs = pts.map(p => p[1]), lo = Math.floor(Math.min(...vs) - (Math.max(...vs) - Math.min(...vs)) * .2), hi = Math.ceil(Math.max(...vs) + .3);
  const x = t => pl + (t - a) / (b - a) * (W - pl - pr), y = v => pt + (hi - v) / (hi - lo) * (H - pt - pb);
  const line = pts.map((p, i) => `${i ? 'L' : 'M'}${x(p[0]).toFixed(1)},${y(p[1]).toFixed(1)}`).join('');
  const base = H - pb, area = `${line}L${x(pts.at(-1)[0]).toFixed(1)},${base}L${x(pts[0][0]).toFixed(1)},${base}Z`;
  let g = '';
  const night = (p, q) => q > p && (g += `<rect x="${x(p)}" y="${pt - 12}" width="${x(q) - x(p)}" height="${base - pt + 12}" fill="rgba(2,8,28,.28)"/>`);
  if (sun.rise && sun.rise > a && sun.rise < b) night(a, sun.rise); if (sun.set && sun.set > a && sun.set < b) night(sun.set, b);
  for (const w of wins) { const p = Math.max(a, w.from), q = Math.min(b, w.to); if (q > p) g += `<rect x="${x(p)}" y="${base - 5}" width="${x(q) - x(p)}" height="5" rx="2.5" fill="var(--fish)" opacity="${w.best ? 1 : .55}"/>`; }
  const step = hi - lo > 16 ? 5 : hi - lo > 8 ? 2 : 1;
  for (let v = Math.ceil(lo / step) * step; v <= hi; v += step) g += `<line x1="${pl}" x2="${W - pr}" y1="${y(v)}" y2="${y(v)}" stroke="var(--sep)" stroke-width=".5"/><text x="${pl - 6}" y="${y(v) + 4}" text-anchor="end" font-size="11" fill="var(--mute)">${v}</text>`;
  const every = W < 420 ? 6 : 3;
  for (let t = a; t < b + 1; t += HR) { const d = tide.local(t), h = t >= b - 1 ? 24 : d.getUTCHours(); if (h % every || d.getUTCMinutes()) continue;
    g += `<text x="${Math.min(Math.max(x(t), pl + 8), W - pr - 10)}" y="${H - 6}" text-anchor="middle" font-size="11" fill="var(--mute)">${h % 24 === 0 ? '12A' : h === 12 ? '12P' : h < 12 ? h + 'A' : h - 12 + 'P'}</text>`; }
  const marks = ev.map(e => { const cx = x(e.t), cy = y(e.v), an = cx < 50 ? 'start' : cx > W - 50 ? 'end' : 'middle';
    return `<circle cx="${cx}" cy="${cy}" r="4" fill="var(--${e.H ? 'tide' : 'low'})" stroke="#0c2c50" stroke-width="2"/><text x="${cx}" y="${e.H ? cy - 10 : Math.min(cy + 19, base - 8)}" text-anchor="${an}" font-size="12" font-weight="600" fill="#fff">${esc(fmt(e.t))}</text>`; }).join('');
  let live = '';
  if (now >= a && now < b && scrub == null) { const h = tide.height(now); live = `<line x1="${x(now)}" x2="${x(now)}" y1="${pt - 12}" y2="${base}" stroke="var(--now)" stroke-width="1.5"/>` + (h != null ? `<circle cx="${x(now)}" cy="${y(h)}" r="6" fill="var(--now)" stroke="#0c2c50" stroke-width="2.5"/>` : ''); }
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  svg.innerHTML = `<defs><linearGradient id="g" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="var(--tide)" stop-opacity=".5"/><stop offset="1" stop-color="var(--tide)" stop-opacity=".04"/></linearGradient></defs>${g}<path d="${area}" fill="url(#g)"/><path d="${line}" fill="none" stroke="var(--tide)" stroke-width="2.5" stroke-linejoin="round"/>${marks}${live}<g id="cursor" style="display:none"><line y1="${pt - 12}" y2="${base}" stroke="#fff" stroke-width="1.5"/><circle r="7" fill="#fff" stroke="var(--tide)" stroke-width="3"/></g>`;
  return {x, y, W, timeAt: px => Math.max(a, Math.min(b - 6e4, a + (px - pl) / (W - pl - pr) * (b - a)))};
}
