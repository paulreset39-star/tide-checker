// The iPhone app's native features. Everything here is optional: on the website these
// calls quietly do nothing.
const cap = window.Capacitor;
export const isApp = !!cap?.isNativePlatform?.();
const call = (m, o = {}) => isApp ? cap.nativePromise('TideNative', m, o) : Promise.reject(new Error('not in the app'));
const quiet = p => p.catch(() => null);
export const haptic = kind => { if (isApp) quiet(call('haptic', {kind})); };   // tick, light, success
export const openMap = o => call('openMap', o);
export const locationAllowed = () => isApp ? call('locationStatus').then(r => r.allowed, () => false)
  : navigator.permissions?.query({name: 'geolocation'}).then(p => p.state === 'granted', () => false) ?? Promise.resolve(false);
export const locate = () => isApp ? call('locate') : new Promise((ok, no) => {
  if (!navigator.geolocation) return no(new Error('Location isn\'t available in this browser.'));
  navigator.geolocation.getCurrentPosition(p => ok({lat: p.coords.latitude, lng: p.coords.longitude}), () => no(new Error('Couldn\'t get your location. Check that location is allowed, or search instead.')), {timeout: 15000, maximumAge: 6e4});
});
export const allowAlerts = () => call('allowAlerts').then(r => r.allowed);
export const scheduleAlerts = items => quiet(call('scheduleAlerts', {items}));
export const shareSpots = spots => { if (isApp) quiet(call('shareSpots', {spots})); };   // for widgets
export const launchSpot = () => isApp ? call('launchSpot').then(r => r.spot || null, () => null) : Promise.resolve(null);
