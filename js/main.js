import {loadStations, nearest, miles, loadTide, weather, marine, observed, alerts as loadAlerts, geocode, store} from './data.js';
import {addDays, parseYmd, DAY, MIN} from './tides.js';
import {sunTimes, moonPhase} from './astro.js';
import {outlook, label as scoreLabel, WEIGHTS, FACTOR} from './fishing.js';
import {drawChart} from './chart.js';
import {setSky} from './sky.js';
import {moonSvg} from './moon.js';
import * as native from './native.js';

const $ = id => document.getElementById(id), HR = 36e5;
const esc = s => String(s).replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const CHEV = '<svg class="chev" viewBox="0 0 8 13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m1.5 1.5 5 5-5 5"/></svg>';
const POPULAR = [['Sarasota', '8726083'], ['Clearwater Beach', '8726724'], ['Key West', '8724580'], ['Destin', '8729511'],
  ['Naples', '8725110'], ['Galveston', '8771450'], ['Port Aransas', '8775237'], ['Myrtle Beach', '8661070'],
  ['Charleston', '8665530'], ['Outer Banks', '8652587'], ['Ocean City, MD', '8570280'], ['Montauk', '8510560'],
  ['Cape Cod', '8447435'], ['San Diego', '9410170'], ['Santa Cruz', '9413745'], ['Seattle', '9447130'], ['Honolulu', '1612340']];

/* ---------- formatting ---------- */
const pad = n => String(n).padStart(2, '0');
const clock = d => `${d.getUTCHours() % 12 || 12}:${pad(d.getUTCMinutes())} ${d.getUTCHours() < 12 ? 'AM' : 'PM'}`;
const hour = d => `${d.getUTCHours() % 12 || 12} ${d.getUTCHours() < 12 ? 'AM' : 'PM'}`;
const dayName = (s, opt = {weekday: 'long', month: 'long', day: 'numeric'}) => new Date(parseYmd(s)).toLocaleDateString('en-US', {...opt, timeZone: 'UTC'});
const ft = v => `${v.toFixed(1)} ft`;
const dur = ms => { const m = Math.max(1, Math.round(ms / MIN)), h = Math.floor(m / 60); return [h && `${h} hr`, m % 60 && `${m % 60} min`].filter(Boolean).join(' '); };
const ago = t => { const m = Math.round((Date.now() - t) / MIN); return m < 2 ? 'just now' : m < 60 ? `${m} min ago` : `${Math.round(m / 60)} hr ago`; };
const compass = d => ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][Math.round(d / 45) % 8];
const SKY = {0: 'Clear', 1: 'Mostly clear', 2: 'Partly cloudy', 3: 'Cloudy', 45: 'Fog', 48: 'Freezing fog', 51: 'Light drizzle', 53: 'Drizzle', 55: 'Heavy drizzle', 56: 'Icy drizzle', 57: 'Icy drizzle', 61: 'Light rain', 63: 'Rain', 65: 'Heavy rain', 66: 'Icy rain', 67: 'Icy rain', 71: 'Light snow', 73: 'Snow', 75: 'Heavy snow', 77: 'Snow', 80: 'Showers', 81: 'Showers', 82: 'Heavy showers', 85: 'Snow showers', 86: 'Snow showers', 95: 'Thunderstorms', 96: 'Thunderstorms', 99: 'Thunderstorms'};
function status(el, t, err) { el.hidden = !t; el.textContent = t || ''; el.classList.toggle('err', !!err); }

/* ---------- places ----------
   key: "s<NOAA id>" for a tide station, "p<id>" for a saved fishing spot (tides from its nearest station) */
let stations = [], cur = null, day = null, data = null, pushed = false;
const favs = () => store.get('tides.favs', []), spots = () => store.get('tides.spots', []);
const station = id => stations.find(s => s.id === id);
function place(key) {
  if (key[0] === 'p') {
    const p = spots().find(x => 'p' + x.id === key), st = p && station(p.station);
    return st ? {key, name: p.name, state: st.state, lat: p.lat, lng: p.lng, st, custom: true, mi: miles(p.lat, p.lng, st.lat, st.lng)} : null;
  }
  const st = station(key.slice(1));
  return st ? {key, name: st.name, state: st.state, lat: st.lat, lng: st.lng, st} : null;
}
const saved = () => [...favs().map(f => place('s' + f.id)), ...spots().map(p => place('p' + p.id))].filter(Boolean);

/* ---------- home ---------- */
const row = (p, sub, val = '') => `<button class="item" data-key="${esc(p.key)}"><span class="main">${esc(p.name)}<span class="sub">${esc(sub)}</span></span><span class="val">${val}</span>${CHEV}</button>`;
const stRow = s => row({key: 's' + s.id, name: s.name}, s.state || 'NOAA station ' + s.id, s.mi == null ? '' : `${s.mi < 10 ? s.mi.toFixed(1) : Math.round(s.mi)} mi`);
function renderList(groups) {
  $('results').innerHTML = groups.filter(g => g.items.length).map(g => `<div class="hdr">${esc(g.title)}</div><div class="group">${g.items.map(stRow).join('')}</div>`).join('');
  refreshHome();
}
function refreshHome() {
  const busy = !!($('results').innerHTML || !$('status').hidden);
  $('popwrap').hidden = busy; $('nearwrap').hidden = busy || !$('nearby').innerHTML;
}
function renderSaved() {
  const f = favs().map(x => place('s' + x.id) || {key: 's' + x.id, name: x.name, state: x.state}), p = spots().map(x => place('p' + x.id)).filter(Boolean);
  $('favwrap').hidden = !f.length; $('favs').innerHTML = f.map(x => row(x, x.state || 'Tide station')).join('');
  $('spotwrap').hidden = !p.length; $('spots').innerHTML = p.map(x => row(x, `Tides from ${x.st.name}`)).join('');
  liveRows();
}
// each saved place shows its tide right now
async function liveRows() {
  for (const p of saved()) loadTide(p.st, Date.now(), Date.now() + DAY).then(t => {
    const now = Date.now(), n = t.next(now), h = t.height(now), el = document.querySelector(`#home [data-key="${p.key}"] .val`);
    if (el && n && h != null) el.innerHTML = `${esc(ft(h))} <span class="${n.H ? 'H' : 'L'}">${n.H ? '↑' : '↓'}</span><span class="sub">${n.H ? 'High' : 'Low'} ${esc(clock(t.local(n.t)))}</span>`;
  }, () => {});
}
async function search(q) {
  q = q.trim(); if (!q) return;
  $('q').blur(); $('results').innerHTML = ''; status($('status'), 'Searching…'); refreshHome();
  try {
    stations = await loadStations();
    const lq = q.toLowerCase(), byName = stations.filter(s => `${s.name} ${s.state}`.toLowerCase().includes(lq)).slice(0, 8);
    let near = [], g = null, offline = '';
    try { g = await geocode(q); if (g) near = nearest(g.lat, g.lng); } catch (e) { offline = e.message; }
    if (!near.length && !byName.length) return status($('status'), offline ? `Couldn't search for places: ${offline}.` : `No results for "${q}". Try a town name or zip code.`, true);
    status($('status'), '');
    renderList([{title: g ? `Near ${g.name}` : 'Nearby', items: near}, {title: 'Stations with that name', items: byName.filter(s => !near.some(n => n.id === s.id))}]);
  } catch (e) { status($('status'), `Couldn't search right now: ${e.message}.`, true); }
}
async function nearMe() {
  $('results').innerHTML = ''; status($('status'), 'Finding your location…'); refreshHome();
  try {
    const p = await native.locate(); stations = await loadStations();
    status($('status'), ''); renderList([{title: 'Near you', items: nearest(p.lat, p.lng)}]);
  } catch (e) { status($('status'), e.message, true); }
  refreshHome();
}
async function nearbyQuietly() {       // only if location was already allowed, so it never prompts
  if (!await native.locationAllowed()) return;
  try { const p = await native.locate(); $('nearby').innerHTML = nearest(p.lat, p.lng, 3).map(stRow).join(''); refreshHome(); } catch {}
}

/* ---------- sheets ---------- */
const sheet = $('sheet');
function openSheet(html) { sheet.innerHTML = html; sheet.showModal(); return sheet; }
sheet.addEventListener('click', e => { if (e.target === sheet || e.target.closest('[data-close]')) sheet.close(); });
function saveSpot(lat, lng) {
  const st = nearest(lat, lng, 1)[0];
  if (!st || st.mi > 60) return openSheet(`<h2 id="sheettitle">No tide station nearby</h2><p>The closest NOAA tide station is ${st ? Math.round(st.mi) : 'too many'} miles from there, too far for useful tide times.</p><div class="btns"><button class="btn go" data-close>OK</button></div>`);
  openSheet(`<h2 id="sheettitle">Save a fishing spot</h2><p>Tides will come from ${esc(st.name)}${st.mi >= .1 ? `, ${st.mi.toFixed(1)} miles away` : ''}. The spot is stored only on this device.</p>
    <form method="dialog"><input type="text" id="spotname" maxlength="40" placeholder="Name, like North jetty" aria-label="Spot name" required autocomplete="off"><div class="btns"><button type="button" class="btn" data-close>Cancel</button><button class="btn go">Save</button></div></form>`);
  sheet.querySelector('form').onsubmit = () => {
    const name = $('spotname').value.trim(); if (!name) return;
    const p = {id: Date.now().toString(36), name, lat: +lat.toFixed(5), lng: +lng.toFixed(5), station: st.id};
    store.set('tides.spots', [...spots(), p]); native.haptic('success'); renderSaved(); syncNative(); open('p' + p.id);
  };
}
async function saveHere() {
  status($('status'), 'Finding your location…');
  try { const p = await native.locate(); stations = await loadStations(); status($('status'), ''); saveSpot(p.lat, p.lng); } catch (e) { status($('status'), e.message, true); }
}
async function showMap() {
  try { stations = await loadStations(); } catch (e) { return status($('status'), `Couldn't load the map: ${e.message}.`, true); }
  const c = cur || saved()[0], o = {stations: stations.map(s => ({key: 's' + s.id, name: s.name, lat: s.lat, lng: s.lng})),
    saved: saved().map(p => ({key: p.key, name: p.name, lat: p.lat, lng: p.lng})), lat: c?.lat ?? 37, lng: c?.lng ?? -96, zoom: c ? 10 : 4};
  const pick = r => r?.key ? open(r.key) : r?.lat != null ? saveSpot(r.lat, r.lng) : null;
  if (native.isApp) return native.openMap(o).then(pick, () => {});
  openSheet('<h2 id="sheettitle">Tide stations</h2><p>Tap a dot for its tides. Right-click or press and hold to save a fishing spot.</p><div id="webmap"></div><div class="btns"><button class="btn" data-close>Done</button></div>');
  try {
    const {webMap} = await import('./webmap.js'), close = await webMap($('webmap'), o, r => { sheet.close(); pick(r); });
    sheet.addEventListener('close', close, {once: true});
  } catch (e) { $('webmap').textContent = e.message; }
}

/* ---------- views ---------- */
function show(view) {
  const st = view === 'station';
  $('home').hidden = st; $('homehead').hidden = st; $('station').hidden = !st;
  for (const i of ['back', 'star']) $(i).hidden = !st;
  $('bell').hidden = !st || !native.isApp; $('near').hidden = st; $('map').hidden = st;
  $('navtitle').textContent = st && cur ? cur.name : 'Tides';
  onScroll(); window.scrollTo(0, 0);
  if (!st) renderSaved();
}
async function open(key, push = true) {
  try { stations = await loadStations(); } catch (e) { show('home'); return status($('status'), `Couldn't load tide stations: ${e.message}.`, true); }
  const p = place(key);
  if (!p) { show('home'); return status($('status'), 'That spot wasn\'t found.', true); }
  cur = p; data = null; store.set('tides.lastkey', key);
  if (push && location.hash !== '#' + key) { history.pushState(null, '', '#' + key); pushed = true; }
  $('sname').textContent = p.name;
  $('smeta').textContent = p.custom ? `Tides from ${p.st.name}${p.mi >= .1 ? `, ${p.mi.toFixed(1)} mi away` : ''}` : `${p.state ? p.state + ' · ' : ''}NOAA station ${p.st.id}`;
  for (const i of ['height', 'dir', 'next', 'alerts', 'fish', 'hl', 'sun', 'wk', 'wx', 'wxnote', 'fishnote', 'chart', 'chartnote']) $(i).innerHTML = '';
  $('nowbox').hidden = true; $('obs').hidden = true; $('removespot').hidden = !p.custom;
  updateStar(); show('station'); setSky(Date.now(), p.lat, p.lng);
  loadTalk(p); loadConditions(p);
  await showDay(null);
}

/* ---------- a day ---------- */
async function showDay(d) {     // null means today at the spot
  const p = cur, want = d, was = day; day = d ?? day;
  status($('sstatus'), data?.tide ? '' : 'Loading tides…');
  const mid = d ? parseYmd(d) + DAY / 2 : Date.now();
  try {
    const tide = await loadTide(p.st, mid - 2 * DAY, mid + 8 * DAY, mid);
    if (cur !== p || (want && day !== want)) return;
    day = want ?? tide.date(Date.now());
    data = {...data, tide}; status($('sstatus'), ''); render();
    for (const n of [-1, 1]) loadTide(p.st, mid + (n * 9 - 1) * DAY, mid + n * 9 * DAY).catch(() => {});
  } catch (e) { if (cur === p && day === want) day = was; if (cur === p) status($('sstatus'), `Couldn't load this day: ${e.message}.${data?.tide ? ' Days you\'ve already viewed still work.' : ''}`, true); }
}
async function loadConditions(p) {
  const put = (k, pr) => pr.then(v => { if (cur === p) { data = {...data, [k]: v}; if (data.tide) render(); } }, e => { if (cur === p) { data = {...data, [k]: {error: e.message}}; if (data.tide) render(); } });
  await Promise.all([put('wx', weather(p)), put('sea', marine(p)), put('obs', observed(p.st)), put('warn', loadAlerts(p))]);
}
const isToday = () => data?.tide && data.tide.date(Date.now()) === day;

let chart = null, plan = null;
function render() {
  const {tide} = data, now = Date.now(), today = isToday(), a = tide.start(day), b = tide.start(addDays(day, 1)), T = t => clock(tide.local(t));
  const ev = tide.between(a, b), sun = sunTimes(a, b, cur.lat, cur.lng);
  plan = outlook({tide, from: a, to: b, lat: cur.lat, lng: cur.lng, hours: data.wx?.d?.hours});
  $('dayname').textContent = dayName(day, {weekday: 'long', month: 'short', day: 'numeric'});

  // top: the tide now, or the day's highest tide
  $('nowbox').hidden = false;
  const h = today ? tide.height(now) : null, n = today && tide.next(now), top = ev.filter(e => e.H).sort((x, y) => y.v - x.v)[0];
  $('height').innerHTML = h != null ? `${esc(h.toFixed(1))}<small>ft</small>` : top ? `${esc(top.v.toFixed(1))}<small>ft</small>` : '–';
  $('dir').innerHTML = today && n ? `<span class="${n.H ? 'H' : 'L'}">${n.H ? 'Rising' : 'Falling'}</span>` : esc(dayName(day));
  $('next').textContent = today && n ? `${n.H ? 'High' : 'Low'} tide ${ft(n.v)} at ${T(n.t)} · ${`in ${dur(n.t - now)}`.replace(/ /g, '\u00a0')}` : top ? `Highest tide at ${T(top.t)}` : 'Predicted tides';
  const lv = today && data.obs?.d?.level, pred = lv && tide.height(lv.t);
  $('obs').hidden = !(lv && pred != null && now - lv.t < 2 * HR);
  if (!$('obs').hidden) { const x = lv.v - pred; $('obs').textContent = `Measured ${ft(lv.v)} at ${T(lv.t)}, ${Math.abs(x) < .1 ? 'matching the prediction' : `${Math.abs(x).toFixed(1)} ft ${x > 0 ? 'above' : 'below'} prediction`}`; }
  $('alerts').innerHTML = (data.warn?.d || []).filter(w => !(w.ends < now)).map(w => `<details class="warn"><summary>${esc(w.event)}<span>${w.ends ? `Until ${esc(dayName(tide.date(w.ends), {weekday: 'long'}))} ${esc(T(w.ends))}. ` : ''}Tap for details</span></summary><p>${esc(w.text || w.headline || '')}</p></details>`).join('');

  // fishing
  const ring = s => `<svg class="score" viewBox="0 0 44 44" role="img" aria-label="Score ${s} of 100"><circle cx="22" cy="22" r="19" fill="none" stroke="var(--fill)" stroke-width="4"/><circle cx="22" cy="22" r="19" fill="none" stroke="var(--fish)" stroke-width="4" stroke-linecap="round" stroke-dasharray="${(s * 1.1938).toFixed(1)} 200" transform="rotate(-90 22 22)"/><text x="22" y="27.5" text-anchor="middle">${s}</text></svg>`.replace('27.500', '27.5');
  const openRows = new Set([...$('fish').querySelectorAll('details[open]')].map(x => x.dataset.i));
  const why = w => `<div class="why">${Object.keys(WEIGHTS).filter(k => k in w.f).map(k => `<div><span>${FACTOR[k]}</span><i style="--w:${Math.round(w.f[k] * 100)}%"></i><em>${Math.round(w.f[k] * WEIGHTS[k])}/${WEIGHTS[k]}</em><small>${esc(w.why[k])}</small></div>`).join('')}</div>`;
  const gust = plan.wins.length && data.wx?.d ? Math.max(...data.wx.d.hours.filter(x => x.t >= a && x.t < b).map(x => x.gust ?? 0)) : 0;
  $('fish').innerHTML = `<div class="item"><span class="main">${today ? 'Today' : esc(dayName(day, {weekday: 'long'}))}<span class="sub">Best two hours of the day</span></span><span class="val">${esc(plan.label)}</span>${ring(plan.score)}</div>` +
    plan.wins.map((w, i) => `<details class="fold" data-i="${i}"${openRows.has(String(i)) ? ' open' : ''}${today && w.to < now ? ' style="opacity:.55"' : ''}><summary class="item"><span class="main">${esc(T(w.from))} – ${esc(T(w.to))}${w.best ? '<span class="badge">Best</span>' : ''}<span class="sub">${esc([w.f.tide > .5 && (w.why.tide.startsWith('rising') ? 'Rising water' : 'Falling water'), w.f.light > .3 && w.why.light.replace('around ', ''), w.f.moon > .4 && w.why.moon].filter(Boolean).join(' · ').replace(/^./, c => c.toUpperCase()) || scoreLabel(w.score))}</span></span>${ring(w.score)}</summary>${why(w)}</details>`).join('') +
    (plan.wins.length ? '' : '<div class="item"><span class="main sub">No stretch stands out on this day.</span></div>');
  $('fishnote').textContent = `${gust >= 30 ? `Gusts up to ${Math.round(gust)} mph are forecast. Check that it's safe first. ` : ''}Tap a time to see how it scored. ${plan.missing.length ? `${plan.missing.map(k => FACTOR[k]).join(' and ')} ${plan.missing.length > 1 ? 'aren\'t' : 'isn\'t'} available for this day, so ${plan.missing.length > 1 ? 'they\'re' : 'it\'s'} left out. ` : ''}A guide based on common fishing wisdom, not a catch prediction.`;

  renderWeather(a, b, today, now, tide);

  // highs and lows
  $('hl').innerHTML = ev.map(e => `<div class="item"${today && e.t < now ? ' style="opacity:.55"' : ''}><span class="dot" style="background:var(--${e.H ? 'tide' : 'low'})"></span><span class="main">${e.H ? 'High tide' : 'Low tide'}<span class="sub">${esc(T(e.t))}</span></span><span class="val">${esc(ft(e.v))}</span></div>`).join('');

  // sun and moon
  const at = today ? now : a + DAY / 2, m = moonPhase(at), days = x => { const k = Math.round((x - at) / DAY); return k < 1 ? 'today' : k === 1 ? 'in 1 day' : `in ${k} days`; };
  const mt = w => plan.moon.find(x => x.what === w && x.t >= a && x.t < b)?.t, cell = (n, t) => `<div><span>${n}</span><b>${t ? esc(T(t)) : '–'}</b></div>`;
  $('sun').innerHTML = `<div class="suns">${cell('Sunrise', sun.rise)}${cell('Sunset', sun.set)}${cell('First light', sun.dawn)}${cell('Last light', sun.dusk)}${cell('Moonrise', mt('moonrise'))}${cell('Moonset', mt('moonset'))}</div>
    <div class="item moonrow">${moonSvg(m.p, {south: cur.lat < 0})}<span class="main">${esc(m.name)}<span class="sub">${Math.round(m.lit * 100)}% lit · full moon ${days(m.full)}, new moon ${days(m.fresh)}</span></span></div>`;

  // week
  $('wk').innerHTML = [...Array(7)].map((_, i) => addDays(day, i)).filter(d => tide.covers(d)).map(d => {
    const s = tide.start(d), evs = tide.between(s, tide.start(addDays(d, 1)));
    return `<div class="item wk${d === day ? ' sel' : ''}" data-day="${d}" role="button" tabindex="0"><span class="dn">${esc(dayName(d, {weekday: 'short'}))}<span class="sub">${esc(dayName(d, {month: 'short', day: 'numeric'}))}</span></span>${moonSvg(moonPhase(s + DAY / 2).p, {small: true, south: cur.lat < 0})}<span class="main evs">${evs.map(e => `<span><span class="${e.H ? 'H' : 'L'}">${e.H ? 'H' : 'L'}</span> ${esc(T(e.t).replace(' AM', 'a').replace(' PM', 'p'))} <span class="v">${esc(e.v.toFixed(1))}</span></span>`).join('')}</span></div>`;
  }).join('');
  draw();
}
function draw() {
  if (!data?.tide || $('station').hidden) return;
  const {tide} = data, a = tide.start(day), b = tide.start(addDays(day, 1));
  chart = drawChart($('chart'), {tide, a, b, now: Date.now(), sun: sunTimes(a, b, cur.lat, cur.lng), wins: plan.wins, fmt: t => clock(tide.local(t)), scrub: scrubT});
  $('chartnote').textContent = `Press and hold, then drag, to read any time.${tide.estimated(a + DAY / 2) ? ' NOAA publishes only highs and lows here, so the curve between them is an estimate.' : ''}`;
  if (scrubT != null) scrubTo(scrubT, false);
}
function renderWeather(a, b, today, now, tide) {
  const w = data.wx, s = data.sea, none = '<b>–</b>';
  if (!w && !s) { $('wx').innerHTML = '<div class="item"><span class="main sub">Loading conditions…</span></div>'; $('wxnote').textContent = ''; return; }
  const mid = today ? now : a + DAY / 2, pick = l => { const r = l?.filter(x => x.t >= a && x.t < b); return r?.length ? r.reduce((x, y) => Math.abs(y.t - mid) < Math.abs(x.t - mid) ? y : x) : null; };
  const c = today && w?.d && now - w.d.now.t < 3 * HR ? w.d.now : pick(w?.d?.hours), sea = pick(s?.d?.hours), temp = today && data.obs?.d?.temp, real = temp && now - temp.t < 3 * HR;
  const arrow = d => `<svg class="arrow" viewBox="0 0 12 12" style="transform:rotate(${Math.round(d + 180)}deg)" aria-hidden="true"><path d="M6 0l4 12-4-3-4 3z" fill="currentColor"/></svg>`;
  const water = real ? temp.v : sea?.sst;
  const strip = (w?.d?.hours || []).filter(x => x.t >= (today ? now - HR : a) && x.t < (today ? now + DAY : b)).filter((_, i) => i % 2 === 0);
  $('wx').innerHTML = `<div class="trio"><div><span>Wind</span>${c?.wind != null ? `<b>${Math.round(c.wind)}<small>mph</small></b><span>${arrow(c.dir)}${compass(c.dir)}, gusts ${Math.round(c.gust)}</span>` : none}</div>
    <div><span>Offshore waves</span>${sea?.wave != null ? `<b>${sea.wave.toFixed(1)}<small>ft</small></b><span>every ${Math.round(sea.period)} sec</span>` : `${none}<span>No data here</span>`}</div>
    <div><span>Water</span>${water != null ? `<b>${Math.round(water)}°<small>F</small></b><span>${real ? 'measured' : 'forecast'}</span>` : `${none}<span>No data here</span>`}</div></div>
    ${c ? `<div class="item" style="border-top:.5px solid var(--sep)"><span class="main">${esc(SKY[c.code] || 'Weather')}<span class="sub">Pressure ${Math.round(c.pressure)} hPa</span></span><span class="val">${Math.round(c.temp)}°F air</span></div>` : ''}
    ${strip.length ? `<div class="strip" tabindex="0" aria-label="Wind by hour">${strip.map(x => `<div>${esc(hour(tide.local(x.t)))}<b>${Math.round(x.wind)}</b>${arrow(x.dir)}${compass(x.dir)}</div>`).join('')}</div>` : ''}`;
  $('wxnote').textContent = !c && !sea ? (w?.error || s?.error ? `Couldn't load conditions: ${w?.error || s?.error}.` : 'Forecasts cover about the next 7 days.')
    : `${w && !w.fresh && w.at ? `You may be offline. Showing conditions from ${ago(w.at)}. ` : ''}Model forecasts. Waves are for open water near here, so sheltered bays and harbors will be calmer.`;
}

/* ---------- reading the chart by touch ---------- */
let scrubT = null, lastTick = null;
function scrubTo(t, buzz = true) {
  scrubT = t;
  const {tide} = data, v = tide.height(t), cur_ = $('cursor'), n = tide.next(t);
  if (v == null || !chart || !cur_) return;
  const x = chart.x(t), tip = $('tip'), text = `${clock(tide.local(t))}  ${ft(v)} ${n ? (n.H ? '↑' : '↓') : ''}`;
  cur_.style.display = ''; cur_.firstChild.setAttribute('x1', x); cur_.firstChild.setAttribute('x2', x);
  cur_.lastChild.setAttribute('cx', x); cur_.lastChild.setAttribute('cy', chart.y(v));
  tip.hidden = false; tip.textContent = text; tip.style.transform = `translateX(${Math.max(0, Math.min(chart.W - tip.offsetWidth, x - tip.offsetWidth / 2))}px)`;
  $('chart').setAttribute('aria-valuetext', text.replace('↑', 'rising').replace('↓', 'falling')); $('chart').setAttribute('aria-valuenow', v.toFixed(1));
  setSky(t, cur.lat, cur.lng);
  const tick = Math.floor((t + tide.off(t)) / HR) + ':' + (n ? n.t : 0);      // one tick per hour and at each high or low
  if (buzz && lastTick && tick !== lastTick) native.haptic('tick');
  lastTick = tick;
}
function endScrub() { if (scrubT == null) return; scrubT = lastTick = null; $('tip').hidden = true; draw(); setSky(Date.now(), cur.lat, cur.lng); }
const px = x => chart.timeAt(x - $('chart').getBoundingClientRect().left);
$('chart').addEventListener('mousemove', e => { if (chart && !touching) scrubTo(px(e.clientX), false); });
$('chart').addEventListener('mouseleave', () => { if (!touching) endScrub(); });
$('chart').addEventListener('blur', endScrub);
$('chart').addEventListener('keydown', e => {
  const k = {ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1}[e.key]; if (!k || !data?.tide) return;
  e.preventDefault(); const a = data.tide.start(day), b = data.tide.start(addDays(day, 1));
  scrubTo(Math.max(a, Math.min(b - MIN, (scrubT ?? (isToday() ? Date.now() : a + DAY / 2)) + k * 15 * MIN)));
});

/* ---------- swiping between days ---------- */
const cards = [...document.querySelectorAll('.day')], pause = ms => new Promise(r => setTimeout(r, ms));
let drag = null, sliding = false, touching = false, hold = 0;
function slide(x, ms = 0) { for (const c of cards) { c.style.transition = ms ? `transform ${ms}ms cubic-bezier(.2,.8,.3,1)` : 'none'; c.style.transform = x ? `translateX(${x}px)` : ''; } }
async function changeDay(dir) {
  if (sliding) return;
  const d = addDays(day, dir); if (!data?.tide) return showDay(d);
  sliding = true; native.haptic('light');
  try { slide(-dir * innerWidth, 180); await Promise.all([pause(180), Promise.race([showDay(d), pause(2500)])]); slide(dir * innerWidth); cards[0].getBoundingClientRect(); slide(0, 260); await pause(260); }
  finally { slide(0); sliding = false; }
}
function endDrag(commit) {
  clearTimeout(hold); const d = drag; drag = null; setTimeout(() => { touching = false; }, 400);
  if (d?.scrub) return endScrub();
  if (!d?.on) return;
  const speed = Math.abs(d.dx) / Math.max(1, Date.now() - d.at);
  if (!commit || (Math.abs(d.dx) < innerWidth * .3 && !(Math.abs(d.dx) > 30 && speed > .4))) return slide(0, 250);
  changeDay(d.dx < 0 ? 1 : -1);
}
for (const c of cards) {
  c.style.touchAction = 'pan-y';
  c.addEventListener('touchstart', e => {
    touching = true;
    if (e.touches.length > 1) return endDrag(false);
    const t = e.touches[0], onChart = !!e.target.closest('#chart');
    // the screen edges belong to swipe-back; the hourly strip scrolls on its own
    if (sliding || !data?.tide || t.clientX < 24 || e.target.closest('.strip')) return;
    const d = drag = {x: t.clientX, y: t.clientY, dx: 0, at: Date.now(), on: false};
    if (onChart) hold = setTimeout(() => { if (drag === d && !d.on) { d.scrub = true; native.haptic('light'); scrubTo(px(d.x), false); } }, 180);
  }, {passive: true});
  c.addEventListener('touchmove', e => {
    if (!drag) return;
    const t = e.touches[0], dx = t.clientX - drag.x, dy = t.clientY - drag.y;
    if (drag.scrub) { if (e.cancelable) e.preventDefault(); return scrubTo(px(t.clientX)); }
    if (!drag.on) {
      if (Math.abs(dy) > 10 && Math.abs(dy) >= Math.abs(dx)) { clearTimeout(hold); drag = null; return; }
      if (Math.abs(dx) < 10) return;
      clearTimeout(hold); drag.on = true;
    }
    if (e.cancelable) e.preventDefault(); drag.dx = dx; slide(dx);
  }, {passive: false});
  c.addEventListener('touchend', () => endDrag(true)); c.addEventListener('touchcancel', () => endDrag(false));
}

/* ---------- favorites, alerts, widgets ---------- */
const ALERTS = {on: false, high: true, low: true, fish: true, lead: 30};
const alertPrefs = key => ({...ALERTS, ...store.get('tides.alerts', {})[key]});
function updateStar() {
  const on = cur.custom || favs().some(f => f.id === cur.st.id);
  $('starpath').setAttribute('fill', on ? 'currentColor' : 'none'); $('star').setAttribute('aria-pressed', on); $('star').hidden = !!cur.custom;
  $('star').setAttribute('aria-label', on ? 'Remove from favorites' : 'Save to favorites');
  const a = alertPrefs(cur.key).on; $('bellpath').setAttribute('fill', a ? 'currentColor' : 'none'); $('bell').setAttribute('aria-pressed', a);
}
function toggleFav() {
  const id = cur.st.id, had = favs().some(f => f.id === id);
  store.set('tides.favs', had ? favs().filter(f => f.id !== id) : [...favs(), {id, name: cur.name, state: cur.state}]);
  native.haptic(had ? 'light' : 'success'); updateStar(); syncNative();
}
function removeSpot() {
  const key = cur.key;
  openSheet(`<h2 id="sheettitle">Remove ${esc(cur.name)}?</h2><p>This deletes the saved spot and its alerts from this device.</p><div class="btns"><button class="btn" data-close>Keep it</button><button class="btn" id="dorem" style="color:var(--red)">Remove</button></div>`);
  $('dorem').onclick = () => { store.set('tides.spots', spots().filter(p => 'p' + p.id !== key)); const a = store.get('tides.alerts', {}); delete a[key]; store.set('tides.alerts', a); store.del('tides.lastkey'); sheet.close(); syncNative(); $('back').click(); };
}
function alertSheet() {
  const key = cur.key, p = alertPrefs(key), sw = (id, t, sub = '') => `<label class="item"><span class="main">${t}${sub ? `<span class="sub">${sub}</span>` : ''}</span><input type="checkbox" class="switch" id="${id}"${p[id.slice(2)] ? ' checked' : ''}></label>`;
  openSheet(`<h2 id="sheettitle">Alerts for ${esc(cur.name)}</h2><p id="alertmsg">Set on this phone for the next 7 days. Open the app once a week to keep them going.</p>
    <div class="group">${sw('a-on', 'Alerts')}</div><div class="group" id="a-more"${p.on ? '' : ' hidden'}>${sw('a-high', 'High tide')}${sw('a-low', 'Low tide')}${sw('a-fish', 'Best fishing time', 'One a day, only when rated Good or better')}
    <label class="item"><span class="main">Tell me</span><select id="a-lead">${[[0, 'at the time'], [15, '15 min before'], [30, '30 min before'], [60, '1 hour before'], [120, '2 hours before']].map(([v, t]) => `<option value="${v}"${p.lead === v ? ' selected' : ''}>${t}</option>`).join('')}</select></label></div><div class="btns"><button class="btn go" data-close>Done</button></div>`);
  sheet.onchange = async e => {
    if (e.target.id === 'a-on' && e.target.checked && !await native.allowAlerts().catch(() => false)) { e.target.checked = false; $('alertmsg').textContent = 'Notifications are off for this app. Turn them on in the iPhone\'s Settings app, under T!DE WATCHER, then try again.'; $('alertmsg').className = 'err'; return; }
    const v = {on: $('a-on').checked, high: $('a-high').checked, low: $('a-low').checked, fish: $('a-fish').checked, lead: +$('a-lead').value};
    $('a-more').hidden = !v.on; store.set('tides.alerts', {...store.get('tides.alerts', {}), [key]: v}); native.haptic('tick'); updateStar(); syncNative();
  };
  sheet.addEventListener('close', () => { sheet.onchange = null; }, {once: true});
}
// Hands saved spots to the widgets, schedules alerts, and stores the coming days for offline use.
let syncTimer = 0;
function syncNative() { clearTimeout(syncTimer); syncTimer = setTimeout(doSync, 600); }
async function doSync() {
  if (!stations.length) return;
  const now = Date.now(), list = saved(), prefs = store.get('tides.alerts', {}), share = [], due = [];
  const all = [...list]; for (const k of [store.get('tides.lastkey'), ...Object.keys(prefs)]) { const p = k && place(k); if (p && !all.some(x => x.key === p.key)) all.push(p); }
  for (const p of all) try {
    const tide = await loadTide(p.st, now - DAY, now + 9 * DAY, now), a = {...ALERTS, ...prefs[p.key]};
    const wx = p.st && await weather(p).catch(() => null), wins = [], good = [];
    for (let i = 0, d = tide.date(now); i < 8 && tide.covers(d); i++, d = addDays(d, 1)) { const o = outlook({tide, from: tide.start(d), to: tide.start(addDays(d, 1)), lat: p.lat, lng: p.lng, hours: wx?.d?.hours}), w = o.wins.find(x => x.best); if (w) wins.push(w); good.push(...o.wins.filter(x => x.score >= 60)); }
    share.push({key: p.key, name: p.name, station: p.st.id, events: tide.ev.filter(e => e.t > now - DAY).map(e => ({t: e.t / 1000, v: e.v, h: e.H, o: e.off / 1000})), wins: good.sort((x, y) => x.from - y.from).map(w => ({from: w.from / 1000, to: w.to / 1000, score: w.score}))});
    if (a.on) {
      const lead = a.lead * MIN, inT = a.lead ? ` in ${a.lead < 60 ? a.lead + ' min' : a.lead === 60 ? '1 hour' : a.lead / 60 + ' hours'}` : ' now', T = t => clock(tide.local(t));
      for (const e of tide.between(now, now + 7 * DAY)) if (e.H ? a.high : a.low) due.push({at: e.t - lead, spot: p.key, title: `${e.H ? 'High' : 'Low'} tide${inT}`, body: `${ft(e.v)} at ${T(e.t)}, ${p.name}`});
      if (a.fish) for (const w of wins) if (w.score >= 60) due.push({at: w.from - lead, spot: p.key, title: `Best fishing${inT}`, body: `${T(w.from)} to ${T(w.to)} at ${p.name}. Score ${w.score} of 100.`});
    }
  } catch {}
  native.shareSpots(share);
  // iOS keeps at most 64 pending alerts
  if (native.isApp) native.scheduleAlerts(due.filter(x => x.at > now + MIN).sort((x, y) => x.at - y.at).slice(0, 60).map(x => ({...x, at: x.at / 1000})));
}

/* ---------- what people are saying ---------- */
const talkCache = {};
const since = sec => { const d = (Date.now() / 1000 - sec) / 86400; return d < 1 ? 'today' : d < 30 ? `${Math.round(d)}d ago` : d < 365 ? `${Math.round(d / 30)}mo ago` : `${Math.round(d / 365)}y ago`; };
async function loadTalk(p) {
  const s = p.st, name = s.name.split(',')[0].replace(/\(.*?\)/g, '').trim(), where = `${name}${s.state ? ' ' + s.state : ''}`, enc = encodeURIComponent;
  $('links').innerHTML = [['Reddit', `https://www.reddit.com/search/?q=${enc(`"${name}" tide OR surf OR fishing OR beach`)}`], ['Google reviews', `https://www.google.com/maps/search/?api=1&query=${enc(where + ' beach')}`],
    ['Fishing reports', `https://www.google.com/search?q=${enc(where + ' fishing report')}`], ['Videos', `https://www.youtube.com/results?search_query=${enc(where + ' beach')}`]].map(([t, u]) => `<a href="${esc(u)}" target="_blank" rel="noopener">${esc(t)}</a>`).join('');
  $('talk').hidden = true; $('talkftr').textContent = '';
  try {
    if (!talkCache[s.id]) {
      const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 8000);
      const r = await fetch(`https://www.reddit.com/search.json?q=${enc(`"${name}" (tide OR tides OR surf OR fishing OR beach)`)}&sort=relevance&t=year&limit=8&raw_json=1`, {signal: ctl.signal}); clearTimeout(timer);
      if (!r.ok) throw new Error(r.status);
      talkCache[s.id] = (await r.json()).data.children.map(c => c.data).filter(x => !x.over_18).slice(0, 5);
    }
    const posts = talkCache[s.id]; if (cur !== p || !posts.length) return;
    $('talk').hidden = false;
    $('talk').innerHTML = posts.map(x => `<a class="item" href="${esc('https://www.reddit.com' + x.permalink)}" target="_blank" rel="noopener"><span class="main"><span class="ttl">${esc(x.title)}</span><span class="sub">r/${esc(x.subreddit)} · ${esc(since(x.created_utc))} · ${esc(x.num_comments)} comments</span></span>${CHEV}</a>`).join('');
    $('talkftr').textContent = 'Recent Reddit posts that mention this spot. Posts are written by Reddit users, not checked by this app.';
  } catch {}      // Reddit often refuses; the links still work
}

/* ---------- events ---------- */
function onScroll() { $('nav').classList.toggle('scrolled', window.scrollY > ($('station').hidden ? 8 : 60)); }
addEventListener('scroll', onScroll, {passive: true});
$('f').addEventListener('submit', e => { e.preventDefault(); search($('q').value); });
const clearBtn = () => { $('clear').style.display = $('q').value ? 'inline-flex' : 'none'; };
$('q').addEventListener('input', clearBtn);
$('clear').addEventListener('click', () => { $('q').value = ''; clearBtn(); $('results').innerHTML = ''; status($('status'), ''); refreshHome(); $('q').focus(); });
$('near').addEventListener('click', nearMe); $('map').addEventListener('click', showMap); $('savehere').addEventListener('click', saveHere);
$('star').addEventListener('click', toggleFav); $('bell').addEventListener('click', alertSheet); $('removespot').addEventListener('click', removeSpot);
$('back').addEventListener('click', () => { if (pushed) { pushed = false; history.back(); } else { history.replaceState(null, '', location.pathname); show('home'); } });
const KEY = /^#([sp]\w+)/;
addEventListener('popstate', () => { pushed = false; const m = location.hash.match(KEY); m ? open(m[1], false) : show('home'); });
document.addEventListener('click', e => {
  const b = e.target.closest('[data-key]'); if (b) return open(b.dataset.key);
  const w = e.target.closest('[data-day]'); if (w) pickDay(w.dataset.day);
});
function pickDay(d) { native.haptic('tick'); showDay(d); $('chart').scrollIntoView({behavior: 'smooth', block: 'center'}); }
$('wk').addEventListener('keydown', e => { const w = e.target.closest('[data-day]'); if (w && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); pickDay(w.dataset.day); } });
$('prev').addEventListener('click', () => changeDay(-1)); $('nextd').addEventListener('click', () => changeDay(1)); $('today').addEventListener('click', () => showDay(null));
new ResizeObserver(draw).observe($('chart'));
function refresh() {
  if ($('station').hidden) { liveRows(); return homeSky(); }
  if (data?.tide && scrubT == null && !drag) { setSky(Date.now(), cur.lat, cur.lng); if (isToday()) render(); }
}
setInterval(refresh, 60000);
document.addEventListener('visibilitychange', () => { if (document.hidden) return; refresh(); if (cur && !$('station').hidden) loadConditions(cur); syncNative(); });
function homeSky() { const p = cur || saved()[0]; setSky(Date.now(), p?.lat ?? 37, p?.lng ?? new Date().getTimezoneOffset() / -4); }

// used by the iPhone app: swipe from the left edge, and taps on widgets and alerts
let swipeY = 0;
window.swipeBack = {
  begin() { swipeY = window.scrollY; show('home'); },
  cancel() { show('station'); window.scrollTo(0, swipeY); },
  commit() { $('back').click(); }
};
window.openSpot = key => { if (KEY.test('#' + key)) { sheet.close(); open(key); } };

/* ---------- start ---------- */
$('popular').innerHTML = POPULAR.map(([n, id]) => `<button class="chip" data-key="s${id}">${esc(n)}</button>`).join('');
(async () => {
  homeSky();
  const old = store.get('tides.last'), start = location.hash.match(KEY)?.[1] || await native.launchSpot() || store.get('tides.lastkey') || (old && 's' + old);
  if (!start) show('home');
  else { if (!location.hash) history.replaceState(null, '', '#' + start); open(start, false); }
  try { stations = await loadStations(); renderSaved(); nearbyQuietly(); syncNative(); } catch {}
})();
