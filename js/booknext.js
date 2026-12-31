// After scanning into a Multi Pass ride: one ride to book next. The lists and times to aim for live in the locked plan.
// Shared per scan as scan:<ride> = { on, day, open: {ride: 1}, none: {ride: 1}, later }. Ridden rides are rode:<ride>.
import { S, get, put } from './core.js';
import * as R from './times.js';
let T = null;
export const useNext = t => { T = t; };
const mins = t => { const [h, m] = t.split(':'); return +h * 60 + +m; };
const list = t => T.nx?.to[t] || [];
const free = id => R.ride(id).st !== 'booked' && !get('rode:' + id);
// An opening ride counts as ridden once its stop is marked done. Skipped, or never marked, still gets offered.
const wants = x => free(x.id) && !(x.miss && get('done:' + x.miss));
export const starts = id => !!T.nx?.to[id];
export const scanned = id => !!get('scan:' + id)?.on;
// The ride at this stop that sets off a suggestion and hasn't been scanned yet.
export const door = i => (i.bk || []).map(b => b[0]).find(id => starts(id) && R.ride(id).st === 'booked' && !scanned(id)) || null;
export function pick(t) {
  const v = get('scan:' + t); if (!v?.on) return null;
  if (Object.keys(v.open || {}).some(id => R.ride(id).st === 'booked')) return null; // one booking per scan, and it's made
  return list(t).find(x => wants(x) && !v.none?.[x.id]) || null;
}
// The newest scan of the day is the one that counts.
export function current(day) {
  const t = Object.keys(T.nx?.to || {}).filter(id => scanned(id) && get('scan:' + id).day === day).sort((a, b) => S.sh['scan:' + b].v.t - S.sh['scan:' + a].v.t)[0], x = t && pick(t);
  return x ? { from: t, later: !!get('scan:' + t).later, ...x } : null;
}
const step = (k, v) => { const was = S.sh[k]?.v ?? null; put(k, v); const at = S.sh[k].at; return () => { if (S.sh[k].at !== at) return false; put(k, was); return true; }; }; // gives back its own undo
export const scan = (t, day) => step('scan:' + t, { on: true, day, t: Date.now(), open: Object.fromEntries(list(t).filter(x => free(x.id)).map(x => [x.id, 1])) });
export const none = (t, id) => { const v = get('scan:' + t); return step('scan:' + t, { ...v, none: { ...v.none, [id]: 1 }, later: false }); };
export const later = (t, on) => step('scan:' + t, { ...get('scan:' + t), later: on });
export const rode = id => step('rode:' + id, true);
// Anything a new time runs into, sits right beside, or can't work with that day. The time we suggested is never called too close.
export function near(id, s, e) {
  const out = R.clashes(id, s, e).map(h => `Overlaps ${h.n}, ${R.span2(h.r)}.`), a = mins(s), b = mins(e), day = T.B.find(x => x[1] === id)[4];
  const aim = Object.values(T.nx?.to || {}).flat().find(x => x.id === id), ok = aim && a >= mins(aim.s) && a <= mins(aim.e);
  if (!ok) for (const o of [...T.B.filter(x => x[4] === day && x[1] !== id).map(x => ({ n: x[2], ...R.ride(x[1]) })).filter(x => x.st === 'booked' && x.s), ...(T.hold || []).filter(h => h.day === day)]) {
    const c = mins(o.s), d = mins(o.e || R.hour(o.s)), gap = c >= b ? c - b : a >= d ? a - d : -1; if (gap >= 0 && gap <= 15) out.push(`Very close to ${o.n}, ${R.span2(o)}.`);
  }
  for (const n of T.nx?.near || []) if (n.day === day && (!n.for || n.for.includes(id)) && a < mins(n.e) && b > mins(n.s)) if (!n.for || a < mins(n.e)) out.push(n.t);
  return out;
}
