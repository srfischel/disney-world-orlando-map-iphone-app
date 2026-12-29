// Unlocking, saved state, clock, location. No trip details live in this file.
export const $ = i => document.getElementById(i);
export const esc = t => String(t ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);

// ---- unlock: the family code opens data/trip.enc.json and names the shared room ----
const bytes = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const b64 = a => btoa(String.fromCharCode(...a));
const KEY = 'otrip-key';

async function open(bits, box) {
  const k = await crypto.subtle.importKey('raw', bits.slice(0, 32), 'AES-GCM', false, ['decrypt']);
  const d = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes(box.iv) }, k, bytes(box.data));
  return {
    trip: JSON.parse(new TextDecoder().decode(d)),
    room: [...bits.slice(32)].map(x => x.toString(16).padStart(2, '0')).join('')
  };
}
const box = () => fetch('data/trip.enc.json').then(r => r.json());

export async function unlockSaved() {
  const k = localStorage.getItem(KEY);
  if (!k) return null;
  const b = await box();
  try { return await open(bytes(k), b); } catch { return null; }
}
export async function unlock(code) {
  const b = await box();
  const raw = new TextEncoder().encode(code.toUpperCase().replace(/[^A-Z0-9]/g, ''));
  const k = await crypto.subtle.importKey('raw', raw, 'PBKDF2', false, ['deriveBits']);
  const bits = new Uint8Array(await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: bytes(b.salt), iterations: b.n }, k, 512));
  const out = await open(bits, b); // throws when the code is wrong
  localStorage.setItem(KEY, b64(bits));
  return out;
}

// ---- state: `me` stays on this phone, `sh` is shared with the family ----
const SK = 'otrip-state';
export const S = { me: { fav: {}, rode: {}, pack: {}, mine: [], pass: {} }, sh: {} };
try {
  const o = JSON.parse(localStorage.getItem(SK) || '{}');
  Object.assign(S.me, o.me); Object.assign(S.sh, o.sh);
} catch { /* start fresh */ }
S.me.dev ||= [...crypto.getRandomValues(new Uint8Array(8))].map(x => x.toString(16).padStart(2, '0')).join('');

const subs = new Set();
export const onChange = f => subs.add(f);
const tell = () => subs.forEach(f => f());
export const persist = () => { try { localStorage.setItem(SK, JSON.stringify(S)); } catch { /* storage full or blocked */ } };
export const setMe = (k, v) => { S.me[k] = v; persist(); tell(); };

let push = () => {};
export const onPush = f => { push = f; };
export const get = k => S.sh[k]?.v ?? null;
export function put(k, v) {
  // Always newer than what we last saw, even if a phone's clock is off.
  const e = { v, at: Math.max(Date.now(), (S.sh[k]?.at || 0) + 1), by: S.me.name || '' };
  S.sh[k] = e; persist(); push(k, e); tell();
}
export function merge(list) {
  let n = 0;
  for (const [k, e] of list) if (e && typeof e.at === 'number' && e.at > (S.sh[k]?.at || 0)) { S.sh[k] = e; n++; }
  if (n) { persist(); tell(); }
}

// ---- clock, always in park time ----
let tz = 'America/New_York', start = null;
export const setClock = (z, s) => { tz = z; start = s; };
const fake = () => { const n = window.__now; return n ? new Date(n) : new Date(); };
export function now() {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
    timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
  }).formatToParts(fake()).map(x => [x.type, x.value]));
  const date = `${p.year}-${p.month}-${p.day}`;
  return { date, min: +p.hour * 60 + +p.minute, day: Math.round((Date.parse(date) - Date.parse(start)) / 864e5) + 1 };
}
export const toMin = t => { const m = /^(\d+):(\d+) ([AP])M$/.exec(t || ''); return m ? (m[1] % 12 + (m[3] === 'P' ? 12 : 0)) * 60 + +m[2] : null; };
export const fmt = t => { const [h, m] = t.split(':').map(Number); return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`; };
export const span = m => m < 60 ? `${m} min` : `${Math.floor(m / 60)} hr${m % 60 ? ` ${m % 60} min` : ''}`;
export const ago = t => { const m = Math.max(0, Math.round((Date.now() - t) / 6e4)); return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.floor(m / 60)} hr ago` : m < 2880 ? '1 day ago' : `${Math.floor(m / 1440)} days ago`; };

// ---- location: only while the app is open, never sent anywhere from here ----
export const geo = { pos: null, err: '', on: false };
let watch = null;
const geoSubs = new Set();
export const onGeo = f => geoSubs.add(f);
export function locate() {
  if (watch !== null) return;
  if (!navigator.geolocation) { geo.err = 'This phone won\'t share its location with the app.'; geoSubs.forEach(f => f()); return; }
  geo.on = true; geo.err = '';
  watch = navigator.geolocation.watchPosition(p => {
    geo.pos = [p.coords.latitude, p.coords.longitude]; geo.acc = p.coords.accuracy; geo.at = Date.now(); geo.err = '';
    if (!S.me.loc) setMe('loc', true);
    geoSubs.forEach(f => f());
  }, e => {
    geo.err = e.code === 1 ? 'Location is off for this app. Turn it on in your phone\'s settings.' : 'Can\'t find you yet. Try outdoors.';
    if (e.code === 1) { stop(); if (S.me.loc) setMe('loc', false); }
    geoSubs.forEach(f => f());
  }, { enableHighAccuracy: true, maximumAge: 10000, timeout: 20000 });
}
export function stop() { if (watch !== null) navigator.geolocation.clearWatch(watch); watch = null; geo.on = false; }
// Save battery: no GPS while the app is in the background.
document.addEventListener('visibilitychange', () => { if (document.hidden) stop(); else if (S.me.loc) locate(); });

export function metres(a, b) {
  const r = Math.PI / 180, x = (b[1] - a[1]) * r * Math.cos((a[0] + b[0]) / 2 * r), y = (b[0] - a[0]) * r;
  return Math.hypot(x, y) * 6371000;
}
// Paths wind, so a straight line is stretched by 30%. Strolling pace, 75 m a minute.
export const walk = m => { const t = Math.max(1, Math.round(m * 1.3 / 75)); return t > 45 ? `${(m / 1609).toFixed(1)} miles away` : `about ${t} min walk`; };
