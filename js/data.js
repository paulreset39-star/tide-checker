// All network data, with offline copies on the device.
import {Tide, pairOffsets, noaaTime, ymd, DAY} from './tides.js';
const API = 'https://api.tidesandcurrents.noaa.gov';
export const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } },
  del(k) { try { localStorage.removeItem(k); } catch {} }
};
export class Offline extends Error {}
async function getJSON(url, ms = 15000) {
  const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), ms);
  try {
    const r = await fetch(url, {signal: ctl.signal});
    if (!r.ok) throw new Error(`the server answered ${r.status}`);
    return await r.json();
  } catch (e) {
    if (e.name === 'AbortError') throw new Offline('it took too long to answer');
    if (e instanceof TypeError) throw new Offline('you appear to be offline');
    throw e;
  } finally { clearTimeout(timer); }
}

/* ---------- stations ---------- */
let stations = null;
// NOAA lists some stations in capitals: "PORT SAN LUIS" reads as "Port San Luis"
const KEEP_CAPS = new Set(['ICWW', 'USCG', 'NOAA', 'III']), SMALL = {ST: 'St', OF: 'of', AT: 'at', ON: 'on', THE: 'the', AND: 'and'};
export const niceName = s => (s.match(/[A-Z]{4,}/g) || []).some(w => !KEEP_CAPS.has(w))
  ? s.replace(/\b[A-Z]{2,}\b/g, (w, i) => KEEP_CAPS.has(w) || (w.length < 3 && !SMALL[w]) ? w : (i && SMALL[w]) || w[0] + w.slice(1).toLowerCase()) : s;
const tidy = list => list.map(s => ({...s, name: niceName(s.name)}));
export async function loadStations() {
  if (stations) return stations;
  const cached = store.get('tides.stations2');
  if (cached && Date.now() - cached.at < 14 * DAY) return (stations = tidy(cached.list));
  try {
    const j = await getJSON(`${API}/mdapi/prod/webapi/stations.json?type=tidepredictions`, 30000);
    stations = j.stations.map(s => ({id: String(s.id), name: s.name, state: s.state || '', lat: +s.lat, lng: +s.lng, full: s.type === 'R'}));
    store.del('tides.stations');
    store.set('tides.stations2', {at: Date.now(), list: stations});
    stations = tidy(stations);
  } catch (e) { if (!cached) throw e; stations = tidy(cached.list); }   // an old list beats none
  return stations;
}
export const miles = (a, b, c, d) => {
  const r = Math.PI / 180, x = Math.sin((c - a) * r / 2) ** 2 + Math.cos(a * r) * Math.cos(c * r) * Math.sin((d - b) * r / 2) ** 2;
  return 3958.8 * 2 * Math.asin(Math.sqrt(x));
};
export const nearest = (lat, lng, n = 8) => stations.map(s => ({...s, mi: miles(lat, lng, s.lat, s.lng)})).sort((a, b) => a.mi - b.mi).slice(0, n);

/* ---------- predictions: 8-day blocks kept on the device ---------- */
const SPAN = 8 * DAY, mem = new Map(), KEEP = 90;
function saveBlock(key, b) {
  const idx = store.get('tides.blocks', []).filter(k => k !== key); idx.push(key);
  while (idx.length > KEEP) store.del(idx.shift());
  while (!store.set(key, b) && idx.length > 1) store.del(idx.shift());
  store.set('tides.blocks', idx);
}
async function fetchBlock(st, k) {
  const a = new Date(k * SPAN), z = new Date(k * SPAN + SPAN - DAY), q = d => ymd(d).replace(/-/g, '');
  const get = async (from, to, x) => {
    const j = await getJSON(`${API}/api/prod/datagetter?product=predictions&application=tide_watcher&datum=MLLW&units=english&format=json&station=${encodeURIComponent(st.id)}&begin_date=${q(from)}&end_date=${q(to)}&${x}`);
    if (j.error) throw new Error(j.error.message);
    return j.predictions;
  };
  const [gmt, loc, curve] = await Promise.all([get(a, z, 'interval=hilo&time_zone=gmt'),
    get(new Date(+a - DAY), new Date(+z + DAY), 'interval=hilo&time_zone=lst_ldt'),
    st.full ? get(a, new Date(+z + DAY), 'interval=15&time_zone=gmt').catch(() => null) : null]);
  return {at: Date.now(), ev: pairOffsets(gmt, loc).map(e => [e.t / 6e4, e.v, e.H ? 1 : 0, e.off / 6e4]),
    c: curve && curve.slice(0, SPAN / 9e5 + 3).map(p => Math.round(p.v * 1000)), t0: curve && noaaTime(curve[0].t)};
}
function block(st, k) {
  const key = `t3:${st.id}:${k}`;
  if (!mem.has(key)) {
    const p = (async () => {
      const old = store.get(key);
      if (old && Date.now() - old.at < 45 * DAY) return old;
      try { const b = await fetchBlock(st, k); saveBlock(key, b); return b; } catch (e) { if (old) return old; throw e; }
    })();
    mem.set(key, p); p.catch(() => mem.delete(key));
  }
  return mem.get(key);
}
// `at` is the moment that has to work. Offline, days further out may be missing.
export async function loadTide(st, from, to, at = from) {
  const ks = []; for (let k = Math.floor((from - DAY) / SPAN); k <= Math.floor((to + DAY) / SPAN); k++) ks.push(k);
  const got = await Promise.allSettled(ks.map(k => block(st, k))), mid = ks.indexOf(Math.floor(at / SPAN));
  const fail = r => { throw r.reason; };
  if (got[mid].status === 'rejected') fail(got[mid]);
  // only an unbroken run of blocks: a hole would draw a false curve
  let i = mid, j = mid; while (got[i - 1]?.status === 'fulfilled') i--; while (got[j + 1]?.status === 'fulfilled') j++;
  const bs = got.slice(i, j + 1).map(r => r.value);
  const tide = new Tide(bs.flatMap(b => b.ev.map(([t, v, H, off]) => ({t: t * 6e4, v, H: !!H, off: off * 6e4}))),
    bs.map(b => b.c && {t0: b.t0, step: 9e5, v: b.c.map(x => x / 1000)}));
  if (!tide.covers(tide.date(at))) fail(got[i - 1] ?? got[j + 1]);
  return tide;
}

/* ---------- live conditions: refreshed, with the last good copy kept ---------- */
async function live(key, ttl, get) {
  const old = store.get(key);
  if (old && Date.now() - old.at < ttl) return {...old, fresh: true};
  try { const d = {at: Date.now(), d: await get()}; store.set(key, d); return {...d, fresh: true}; }
  catch (e) { if (old && Date.now() - old.at < 12 * 36e5) return {...old, fresh: false}; throw e; }
}
const spotKey = s => `${s.lat.toFixed(2)},${s.lng.toFixed(2)}`;
const zip = (h, map) => h.time.map((t, i) => { const o = {t: t * 1000}; for (const k in map) o[k] = h[map[k]]?.[i] ?? null; return o; });
export const weather = s => live('w2:' + spotKey(s), 20 * 6e4, async () => {
  const j = await getJSON(`https://api.open-meteo.com/v1/forecast?latitude=${s.lat}&longitude=${s.lng}&current=temperature_2m,weather_code,wind_speed_10m,wind_direction_10m,wind_gusts_10m,pressure_msl&hourly=temperature_2m,weather_code,wind_speed_10m,wind_gusts_10m,wind_direction_10m,pressure_msl,precipitation_probability&past_days=1&forecast_days=8&wind_speed_unit=mph&temperature_unit=fahrenheit&timeformat=unixtime&timezone=GMT`);
  const c = j.current;
  return {now: {t: c.time * 1000, temp: c.temperature_2m, code: c.weather_code, wind: c.wind_speed_10m, dir: c.wind_direction_10m, gust: c.wind_gusts_10m, pressure: c.pressure_msl},
    hours: zip(j.hourly, {temp: 'temperature_2m', code: 'weather_code', wind: 'wind_speed_10m', gust: 'wind_gusts_10m', dir: 'wind_direction_10m', pressure: 'pressure_msl', rain: 'precipitation_probability'})};
});
export const marine = s => live('m2:' + spotKey(s), 60 * 6e4, async () => {
  const j = await getJSON(`https://marine-api.open-meteo.com/v1/marine?latitude=${s.lat}&longitude=${s.lng}&hourly=wave_height,wave_period,wave_direction,sea_surface_temperature&forecast_days=8&length_unit=imperial&timeformat=unixtime&timezone=GMT`);
  const hours = zip(j.hourly, {wave: 'wave_height', period: 'wave_period', dir: 'wave_direction', sst: 'sea_surface_temperature'});
  return {hours: hours.map(h => ({...h, sst: h.sst == null ? null : h.sst * 9 / 5 + 32}))};
});
// measured by the tide station itself; most stations only publish predictions
export const observed = st => live('o2:' + st.id, 6 * 6e4, async () => {
  const get = async p => {
    const j = await getJSON(`${API}/api/prod/datagetter?product=${p}&date=latest&station=${encodeURIComponent(st.id)}&datum=MLLW&units=english&time_zone=gmt&format=json&application=tide_watcher`);
    const r = j.data?.[0]; return r && r.v !== '' ? {v: +r.v, t: noaaTime(r.t)} : null;
  };
  const [level, temp] = await Promise.all([get('water_level'), get('water_temperature').catch(() => null)]);
  return {level, temp};
});
export const alerts = s => live('a2:' + spotKey(s), 10 * 6e4, async () => {
  const j = await getJSON(`https://api.weather.gov/alerts/active?point=${s.lat.toFixed(4)},${s.lng.toFixed(4)}`);
  return j.features.map(f => f.properties).filter(p => p.status === 'Actual')
    .map(p => ({event: p.event, headline: p.headline, severity: p.severity, ends: Date.parse(p.ends || p.expires), area: p.areaDesc, text: p.description}));
});
export async function geocode(q) {
  const g = await getJSON(`https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(q)}`);
  return g[0] ? {lat: +g[0].lat, lng: +g[0].lon, name: g[0].display_name.split(',').slice(0, 2).join(',')} : null;
}
