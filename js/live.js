// Weather (Open-Meteo) and ride waits (ThemeParks.wiki). Last good answer is kept, with its time.
const K = 'otrip-live';
export const L = { wx: null, wait: {}, err: {} };
try { Object.assign(L, JSON.parse(localStorage.getItem(K) || '{}'), { err: {} }); } catch { /* nothing saved */ }
const save = () => { try { localStorage.setItem(K, JSON.stringify({ wx: L.wx, wait: L.wait })); } catch { /* full */ } };
const grab = async u => { const r = await fetch(u, { signal: AbortSignal.timeout(12000) }); if (!r.ok) throw new Error(r.status); return r.json(); };
const busy = {};
async function once(k, f) { if (busy[k]) return false; busy[k] = 1; try { await f(); L.err[k] = 0; save(); return true; } catch { L.err[k] = 1; return true; } finally { busy[k] = 0; } }

export const weather = () => (!L.wx || Date.now() - L.wx.at > 18e5) ? once('wx', async () => {
  const j = await grab('https://api.open-meteo.com/v1/forecast?latitude=28.42&longitude=-81.52&current=temperature_2m,weather_code&hourly=temperature_2m,precipitation_probability,weather_code&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max,weather_code&temperature_unit=fahrenheit&timezone=America%2FNew_York&forecast_days=16');
  L.wx = { at: Date.now(), now: [Math.round(j.current.temperature_2m), j.current.weather_code], days: {} };
  j.daily.time.forEach((d, i) => {
    L.wx.days[d] = { hi: Math.round(j.daily.temperature_2m_max[i]), lo: Math.round(j.daily.temperature_2m_min[i]), rain: j.daily.precipitation_probability_max[i], code: j.daily.weather_code[i], h: [] };
  });
  j.hourly.time.forEach((t, i) => { const [d, h] = t.split('T'); L.wx.days[d]?.h.push([+h.slice(0, 2), Math.round(j.hourly.temperature_2m[i]), j.hourly.precipitation_probability[i], j.hourly.weather_code[i]]); });
}) : Promise.resolve(false);

export const sky = c => c === 0 ? 'Clear' : c <= 2 ? 'Mostly sunny' : c === 3 ? 'Cloudy' : c <= 48 ? 'Fog' : c <= 57 ? 'Drizzle' : c <= 67 ? 'Rain' : c <= 77 ? 'Snow' : c <= 82 ? 'Showers' : 'Storms';

// park key -> ThemeParks.wiki park id, filled from data/parks.json
export const waits = (park, id) => (id && (!L.wait[park] || Date.now() - L.wait[park].at > 24e4)) ? once('wait-' + park, async () => {
  const j = await grab(`https://api.themeparks.wiki/v1/entity/${id}/live`);
  const r = {};
  for (const x of j.liveData || []) if (x.entityType === 'ATTRACTION') r[x.name] = [x.status, x.queue?.STANDBY?.waitTime ?? null];
  if (!Object.keys(r).length) throw new Error('empty');
  L.wait[park] = { at: Date.now(), r };
}) : Promise.resolve(false);

const norm = s => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f'\u2019\u2018]/g, '').replace(/[^a-z0-9]+/g, ' ').replace(/\b(the|of|and|s|a|n|across america|around the world)\b/g, ' ').replace(/\s+/g, ' ').trim();
export function waitFor(park, name) {
  const w = L.wait[park]; if (!w) return null;
  // Our short name must have every word inside the official one; the shortest official name wins.
  const n = norm(name).split(' '), k = Object.keys(w.r).filter(x => { const o = norm(x).split(' '); return n.every(t => o.includes(t)); }).sort((x, y) => x.length - y.length)[0];
  // Waits older than 20 minutes aren't shown as current.
  return k ? { st: w.r[k][0], min: w.r[k][1], at: w.at, old: Date.now() - w.at > 12e5 } : null;
}
