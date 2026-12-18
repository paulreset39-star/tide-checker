// Website map (the iPhone app uses Apple Maps instead). Loaded only when opened.
const load = (tag, attrs) => new Promise((ok, no) => document.head.append(Object.assign(document.createElement(tag), attrs, {onload: ok, onerror: () => no(new Error('Couldn\'t load the map.'))})));
export async function webMap(el, {stations, saved, lat, lng, zoom}, pick) {
  if (!window.L) await Promise.all([load('link', {rel: 'stylesheet', href: 'vendor/leaflet/leaflet.css'}), load('script', {src: 'vendor/leaflet/leaflet.js'})]);
  const map = L.map(el, {preferCanvas: true, minZoom: 3, maxZoom: 16}).setView([lat, lng], zoom);
  L.tileLayer('https://basemap.nationalmap.gov/arcgis/rest/services/USGSTopo/MapServer/tile/{z}/{y}/{x}', {maxZoom: 16, attribution: 'Map: U.S. Geological Survey'}).addTo(map);
  const label = s => { const d = document.createElement('div'), b = document.createElement('button'); d.append(s.name, document.createElement('br')); b.textContent = 'See tides'; b.style.cssText = 'color:#0a5fb8;font-weight:600;min-height:36px'; b.onclick = () => pick({key: s.key}); d.append(b); return d; };
  for (const s of stations) L.circleMarker([s.lat, s.lng], {radius: 6, color: '#fff', weight: 1.5, fillColor: '#0b7f95', fillOpacity: .95}).bindPopup(() => label(s)).addTo(map);
  for (const s of saved) L.circleMarker([s.lat, s.lng], {radius: 9, color: '#fff', weight: 2, fillColor: '#e08a00', fillOpacity: 1}).bindPopup(() => label(s)).addTo(map);
  map.on('contextmenu', e => pick({lat: e.latlng.lat, lng: e.latlng.lng}));
  return () => map.remove();
}
