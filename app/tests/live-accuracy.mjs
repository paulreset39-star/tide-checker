// Compares the app's own numbers with NOAA and the US Naval Observatory (needs internet).
globalThis.localStorage = {m: new Map(), getItem(k) { return this.m.get(k) ?? null; }, setItem(k, v) { this.m.set(k, v); }, removeItem(k) { this.m.delete(k); }};
const {loadTide, loadStations} = await import('../../js/data.js');
const {noaaTime, ymd, DAY, Tide} = await import('../../js/tides.js');
const {sunTimes, moonTimes} = await import('../../js/astro.js');
const IDS = {Monterey: '9413450', 'Key West': '8724580', Seattle: '9447130', Honolulu: '1612340', Galveston: '8771450', Montauk: '8510560', Anchorage: '9455920', 'San Juan PR': '9755371', 'Santa Cruz (S)': '9413745', 'Pago Pago': '1770000'};
const list = await loadStations(), get = async u => (await fetch(u)).json(); let bad = 0;
await Promise.all(Object.entries(IDS).map(async ([name, id]) => {
  const st = list.find(s => s.id === id), now = Date.now(), tide = await loadTide(st, now, now + 2 * DAY), d = tide.date(now + DAY), a = tide.start(d), b = a + DAY;
  const P = `https://api.tidesandcurrents.noaa.gov/api/prod/datagetter?product=predictions&application=tide_watcher&datum=MLLW&units=english&format=json&time_zone=lst_ldt&station=${id}&begin_date=${d.replace(/-/g, '')}&end_date=${d.replace(/-/g, '')}&interval=`;
  const hl = (await get(P + 'hilo')).predictions, mine = tide.between(a, b), same = hl.length === mine.length && hl.every((p, i) => noaaTime(p.t) === mine[i].t + mine[i].off && +p.v === mine[i].v);
  let curve = 'n/a', cosine = '';
  if (st.full) {
    const c = (await get(P + '6')).predictions, cos = new Tide(tide.ev), err = t => c.map(p => Math.abs(t.height(noaaTime(p.t) - tide.off(a)) - p.v));
    const e = Math.max(...err(tide)), ce = err(cos); curve = e.toFixed(3); cosine = `cosine avg ${(ce.reduce((x, y) => x + y) / ce.length).toFixed(2)} max ${Math.max(...ce).toFixed(2)}`; if (e > .05) bad++;
  }
  const u = (await get(`https://aa.usno.navy.mil/api/rstt/oneday?date=${d}&coords=${st.lat},${st.lng}&tz=${tide.off(a) / 36e5}`)).properties.data;
  const s = sunTimes(a, b, st.lat, st.lng), m = moonTimes(a, b, st.lat, st.lng), clock = x => a + Date.parse(`1970-01-01T${x.time.slice(0, 5)}Z`);
  const diff = (l, phen, t) => { const x = l.find(y => y.phen === phen); return x && t ? Math.abs(t - clock(x)) / 6e4 : 0; };
  const sun = Math.max(diff(u.sundata, 'Rise', s.rise), diff(u.sundata, 'Set', s.set)), mo = Math.max(...[['Rise', 'moonrise'], ['Set', 'moonset'], ['Upper Transit', 'moon overhead']].map(([p, w]) => diff(u.moondata, p, m.find(x => x.what === w)?.t)));
  if (!same || sun > 3 || mo > 6) bad++;
  console.log(`${name.padEnd(15)} ${d} utc${tide.off(a) / 36e5} highs/lows ${same ? 'identical' : 'DIFFERENT'} | curve max err ${curve} ft ${cosine} | sun ${sun.toFixed(1)} min | moon ${mo.toFixed(1)} min`);
}));
console.log(bad ? `${bad} PROBLEMS` : 'ALL WITHIN LIMITS'); process.exit(bad ? 1 : 0);
