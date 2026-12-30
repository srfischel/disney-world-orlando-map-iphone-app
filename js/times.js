// Ride times: what the plan says, plus anything the family changed. Changes live in the shared state, never in the plan.
import { S, put, toMin, fmt } from './core.js';
let T = null;
export const useTrip = t => { T = t; };
export const LABEL = { booked: 'Booked', open: 'Not booked', line: 'Regular line' };
export const plan = id => T.win[id] || { s: null, e: null, st: 'open' };
const pick = v => ({ s: v.s || null, e: v.e || null, st: LABEL[v.st] ? v.st : 'open' });
// Newest wins: a change made here, or a time typed into an older version of the app. Otherwise the plan.
export function ride(id) {
  const c = S.sh['ride:' + id], t = S.sh['time:' + id];
  if (t?.v && t.at > (c?.at || 0) && (plan(id).st !== 'booked' || t.at > T.asOf)) return { s: t.v, e: null, st: 'booked' };
  return c?.v && !c.v.base ? pick(c.v) : plan(id);
}
const same = (a, b) => a.st === b.st && a.s === b.s && a.e === b.e;
export const changed = id => !same(ride(id), plan(id));
export const last = id => { const c = S.sh['ride:' + id]; return c?.v && c.at >= (S.sh['time:' + id]?.at || 0) ? c : null; };
export function save(id, n) {
  const was = ride(id), v = { ...pick(n), was }; if (n.st !== 'booked') v.s = v.e = null;
  put('ride:' + id, v); return S.sh['ride:' + id].at;
}
export function undo(id) {
  const c = last(id); if (!c?.v.was || c.v.un) return false;
  const w = pick(c.v.was); put('ride:' + id, { ...w, was: ride(id), un: true, ...(same(w, plan(id)) ? { base: true } : {}) }); return true;
}
// "12:10 to 1:10 PM"
export const span2 = r => { if (!r.s) return ''; if (!r.e) return fmt(r.s); const a = fmt(r.s), b = fmt(r.e); return `${a.slice(-2) === b.slice(-2) ? a.slice(0, -3) : a} to ${b}`; };
export const say = r => r.st === 'booked' ? `${LABEL.booked}${r.s ? ', ' + span2(r) : ''}` : LABEL[r.st];
const mins = t => { const [h, m] = t.split(':'); return +h * 60 + +m; };
export const hour = t => { const m = Math.min(mins(t) + 60, 1439); return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; };
// What a new time would run into that day. Times that only touch are fine.
// `next` holds other new times about to be saved with it.
export function clashes(id, s, e, next = {}) {
  const day = T.B.find(b => b[1] === id)[4], hit = (a, b) => mins(s) < mins(b) && mins(a) < mins(e);
  return [...T.B.filter(b => b[4] === day && b[1] !== id).map(b => ({ n: b[2], r: next[b[1]] || ride(b[1]) })).filter(x => x.r.st === 'booked' && x.r.s),
    ...(T.hold || []).filter(h => h.day === day).map(h => ({ n: h.n, r: h }))].filter(x => hit(x.r.s, x.r.e || hour(x.r.s)));
}
// Sentences in the plan hold a slot where a ride's time goes, so an edit shows up there too.
export function fillIn(json) {
  const short = t => t && fmt(t).slice(0, -3);
  return json.replace(/\{([a-z]+):([\w-]+)(?:\|([^}]*))?\}/g, (_, k, id, txt) => {
    const r = ride(id), p = plan(id), on = r.st === 'booked' && r.s, w = on && (r.e ? `${short(r.s)} to ${short(r.e)}` : `from ${short(r.s)}`), none = r.st === 'line' ? 'Use the regular line.' : 'No pass right now.';
    if (k === 'p') return on ? `Your pass works from ${w.replace(/^from /, '')}.` : none;
    if (k === 'q') return on ? `With your pass, ${w}.` : none;
    if (k === 'n') return on ? short(r.s) : r.st === 'line' ? '(regular line)' : '(no pass)';
    if (k === 's') return short(on ? r.s : p.s) || 'any time';
    if (k === 'e') return short(on ? r.e || hour(r.s) : p.e) || 'any time';
    return same(r, p) ? txt : `${T.B.find(b => b[1] === id)?.[2]}: ${on ? `pass, ${span2(r)}` : r.st === 'line' ? 'regular line' : 'no pass right now'}.`;
  });
}
