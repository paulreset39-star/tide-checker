// Offline checks: node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';
import {Tide, pairOffsets, DAY} from '../../js/tides.js';
import {sunTimes, moonTimes, moonPhase, nextPhase} from '../../js/astro.js';
import {outlook} from '../../js/fishing.js';
const T = x => Date.parse(x), near = (a, b, min, what) => assert.ok(Math.abs(a - b) <= min * 6e4, `${what}: off by ${((a - b) / 6e4).toFixed(1)} min`);

// NOAA 9413450 across the March 2027 clock change (real responses)
const g = [['2027-03-13 08:45', '5.251', 'H'], ['2027-03-13 16:17', '0.241', 'L'], ['2027-03-13 23:01', '2.964', 'H'], ['2027-03-14 02:46', '2.451', 'L'], ['2027-03-14 09:33', '5.254', 'H'], ['2027-03-14 17:33', '0.084', 'L'], ['2027-03-15 01:00', '2.926', 'H']];
const l = [['2027-03-13 00:45', '5.251', 'H'], ['2027-03-13 08:17', '0.241', 'L'], ['2027-03-13 15:01', '2.964', 'H'], ['2027-03-13 18:46', '2.451', 'L'], ['2027-03-14 01:33', '5.254', 'H'], ['2027-03-14 10:33', '0.084', 'L'], ['2027-03-14 18:00', '2.926', 'H']];
const o = a => a.map(([t, v, type]) => ({t, v, type}));
test('daylight saving change inside a week', () => {
  const tide = new Tide(pairOffsets(o(g), o(l)));
  assert.equal(tide.off(T('2027-03-14T09:59Z')), -8 * 36e5);
  assert.equal(tide.off(T('2027-03-14T10:01Z')), -7 * 36e5);
  assert.equal(tide.start('2027-03-14'), T('2027-03-14T08:00Z'));
  assert.equal(tide.start('2027-03-15') - tide.start('2027-03-14'), 23 * 36e5);
  assert.equal(tide.date(T('2027-03-15T06:30Z')), '2027-03-14');
});
test('estimated curve hits highs and lows exactly and stays between them', () => {
  const tide = new Tide(pairOffsets(o(g), o(l)));
  for (const e of tide.ev.slice(1)) assert.ok(Math.abs(tide.height(e.t) - e.v) < 1e-9);
  const h = tide.height(T('2027-03-13T12:00Z')); assert.ok(h > .241 && h < 5.251);
  assert.equal(tide.height(T('2027-04-01T00:00Z')), null);
});
test('sun and moon match the US Naval Observatory (Santa Cruz, 19 Dec 2026)', () => {
  const a = T('2026-12-19T08:00Z'), b = a + DAY, s = sunTimes(a, b, 36.96, -122.02), m = moonTimes(a, b, 36.96, -122.02), at = w => m.find(x => x.what === w).t;
  near(s.rise, T('2026-12-19T15:16Z'), 2, 'sunrise'); near(s.set, T('2026-12-20T00:54Z'), 2, 'sunset');
  near(s.dawn, T('2026-12-19T14:47Z'), 2, 'dawn'); near(s.dusk, T('2026-12-20T01:23Z'), 2, 'dusk');
  near(at('moonset'), T('2026-12-19T10:20Z'), 4, 'moonset'); near(at('moonrise'), T('2026-12-19T21:11Z'), 4, 'moonrise'); near(at('moon overhead'), T('2026-12-20T04:15Z'), 4, 'transit');
});
test('moon phases match the US Naval Observatory', () => {
  for (const [d, t] of [[270, '2026-12-01T06:08Z'], [0, '2026-12-09T00:52Z'], [90, '2026-12-17T05:42Z'], [180, '2026-12-24T01:28Z'], [270, '2026-12-30T18:59Z'], [0, '2027-01-07T20:24Z'], [90, '2027-01-15T20:34Z'], [180, '2027-01-22T12:17Z']])
    near(nextPhase(T(t) - 3 * DAY, d), T(t), 60, `phase ${d} ${t}`);
  assert.equal(moonPhase(T('2026-12-24T01:28Z')).name, 'Full moon');
});
const flat = wind => [...Array(60)].map((_, i) => ({t: T('2027-03-12T00:00Z') + i * 36e5, wind, pressure: 1015}));
test('fishing score is bounded, explained, and reacts to wind', () => {
  const tide = new Tide(pairOffsets(o(g), o(l))), q = {tide, from: tide.start('2027-03-13') + 36e5, to: tide.start('2027-03-14'), lat: 36.6, lng: -121.9};
  const calm = outlook({...q, hours: flat(5)}), windy = outlook({...q, hours: flat(35)}), none = outlook(q);
  assert.ok(calm.slots.every(x => x.score >= 0 && x.score <= 100)); assert.ok(calm.score > windy.score);
  assert.deepEqual(none.missing, ['wind', 'pressure']); assert.ok(calm.wins.length && calm.wins.every(w => w.to > w.from && w.why.tide));
  for (let i = 1; i < calm.wins.length; i++) assert.ok(calm.wins[i].from >= calm.wins[i - 1].to, 'windows must not overlap');
});

test('offline, saved days still load, and a day that is not saved fails', async () => {
  const box = new Map();
  globalThis.localStorage = {getItem: k => box.get(k) ?? null, setItem: (k, v) => box.set(k, String(v)), removeItem: k => box.delete(k), get length() { return box.size; }, key: i => [...box.keys()][i]};
  globalThis.fetch = () => Promise.reject(new TypeError('offline'));
  const {loadTide, niceName} = await import('../../js/data.js');
  const D = 864e5, k = 2566, ev = []; for (let t = k * 8 * D, h = 0; t < (k + 1) * 8 * D; t += 6.2 * 36e5, h ^= 1) ev.push([t / 6e4, h ? 5 : 0, h, 0]);
  box.set(`t3:X:${k}`, JSON.stringify({at: Date.now(), ev, c: null, t0: null}));
  const mid = k * 8 * D + 3.5 * D, tide = await loadTide({id: 'X'}, mid - 2 * D, mid + 8 * D, mid);
  assert.ok(tide.covers(tide.date(mid))); assert.ok(!tide.covers(tide.date(mid + 8 * D)));
  await assert.rejects(loadTide({id: 'X'}, mid + 6 * D, mid + 16 * D, mid + 8 * D));
  assert.equal(niceName('PORT SAN LUIS'), 'Port San Luis'); assert.equal(niceName('Palm Valley, ICWW'), 'Palm Valley, ICWW');
  assert.equal(niceName('CHARLOTTE AMALIE, ST. THOMAS ISLAND'), 'Charlotte Amalie, St. Thomas Island'); assert.equal(niceName('HAMPTON ROADS (Sewells Point)'), 'Hampton Roads (Sewells Point)');
});
