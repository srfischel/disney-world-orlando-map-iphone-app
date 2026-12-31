// Fits a day around its pass times. How long each stop takes, and when it can happen, lives in the locked plan.
// Shared per day as plan:<day> = { o: {stop: '09:00'}, x: {ride: '10:00'}, h: {ride: stop} }: moved stops, rides with their own stop, rides done during another stop.
import { S, get, put, toMin, fmt, now } from './core.js';
import * as R from './times.js';
let T = null;
const mins = t => { const [h, m] = t.split(':'); return +h * 60 + +m; }, hm = m => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const RIDE = 35, own = id => 'r-' + id;
const over = id => !!get('done:' + id) || !!get('skip:' + id);
const rides = d => T.B.filter(b => b[4] === d).map(b => ({ id: b[1], n: b[2], r: R.ride(b[1]) })).filter(x => x.r.st === 'booked' && x.r.s).map(x => ({ ...x, s: mins(x.r.s), e: mins(x.r.e || R.hour(x.r.s)) }));
const cfg = id => T.adj.s[id] || {};
export const days = () => T?.adj ? [...new Set(T.B.map(b => b[4]))] : [];
export const sig = () => days().map(d => JSON.stringify(get('plan:' + d) || 0)).join();

// Puts the family's adjusted times on top of the plan. Runs every time the plan is rebuilt.
export function apply(t) {
  T = t; if (!T.adj) return;
  for (const d of days()) {
    const D = T.D[d - 1], v = get('plan:' + d); for (const i of D.i) { i.tm0 = i.tm; for (const b of i.bk || []) (T.home ||= {})[b[0]] = i.id; }
    if (!v) continue;
    const pull = id => { for (const i of D.i) if (i.bk?.some(b => b[0] === id)) { const b = i.bk.find(q => q[0] === id); i.bk = i.bk.filter(q => q[0] !== id); return b; } return null; };
    for (const i of D.i) if (v.o?.[i.id]) i.tm = fmt(v.o[i.id]);
    for (const [id, at] of Object.entries(v.h || {})) { const h = D.i.find(i => i.id === at); if (h && R.ride(id).st === 'booked' && T.home[id] !== at) (h.bk ||= []).push([...pull(id).slice(0, 2)]); }
    for (const [id, s] of Object.entries(v.x || {})) {
      if (R.ride(id).st !== 'booked') continue;
      const home = D.i.find(i => i.id === T.home[id]), b = pull(id), n = T.B.find(q => q[1] === id)[2]; if (!b) continue;
      const alone = cfg(home.id).alone; if (alone && T.adj.main[id]) Object.assign(home, alone);
      D.i.push({ id: own(id), tm: fmt(s), tm0: null, n, b: 'Your pass is for around now.', bk: [[id, b[1]]], extra: home.id, ic: home.ic });
      if (T.at?.[home.id]) T.at[own(id)] = T.at[home.id]; if (T.art?.[home.id]) T.art[own(id)] = T.art[home.id];
    }
    D.i = D.i.map((i, k) => [i, toMin(i.tm), k]).sort((a, b) => a[1] - b[1] || a[2] - b[2]).map(x => x[0]);
  }
}
const stops = d => T.D[d - 1].i, holder = (d, id) => stops(d).find(i => i.bk?.some(b => b[0] === id));
// A ride is behind us once we've scanned in, said we rode it, or finished its stop after the time was set.
const ridden = (d, id) => { if (get('rode:' + id) || get('scan:' + id)?.on) return true; const h = holder(d, id); return !!h && over(h.id) && (S.sh['done:' + h.id]?.at || S.sh['skip:' + h.id]?.at || 0) > (R.last(id)?.at || 0); };
const live = (d, x) => !ridden(d, x.id) && !(now().day > d);
const fits = (d, x) => { const h = holder(d, x.id); if (!h || over(h.id)) return false; const a = toMin(h.tm), len = h.extra ? RIDE : cfg(h.id).n || 30; return T.adj.main[x.id] || h.extra ? a >= x.s && a <= x.e - 10 : a <= x.e - 25 && a + len - 20 >= x.s; };
// Booked rides whose stop is at the wrong time.
export const misfits = d => T.adj && days().includes(d) ? rides(d).filter(x => live(d, x) && !fits(d, x)) : [];

// The best order for the day, or null. It starts from the plan we made, so undoing a time brings the plan back.
export function solve(d) {
  const t = now(), today = t.day === d, items = [], o = {}, x = {}, h = {}, base = stops(d).filter(i => !i.extra), cur = get('plan:' + d) || {};
  for (const i of stops(d)) if (over(i.id)) { if (i.extra) x[i.bk[0][0]] = hm(toMin(i.tm)); else if (i.tm !== i.tm0) o[i.id] = hm(toMin(i.tm)); }
  const left = base.filter(i => !over(i.id)), at = i => toMin(i.tm), begun = today ? stops(d).filter(i => !over(i.id) && at(i) <= t.min) : [], here = begun.at(-1);
  const need = rides(d).filter(q => live(d, q)), dom = Object.fromEntries(left.map(i => { const c = cfg(i.id), w = toMin(i.tm0); return [i.id, { id: i.id, w, w0: w, lo: c.lock ? w : c.lo ?? w, hi: c.lock ? w : c.hi ?? w, n: c.n || 30, m: c.m || 30, lead: c.lead || 0 }]; }));
  if (now().day > d) return null;
  const solo = q => { const c = T.adj.ride?.[q.id] || {}; items.push({ id: own(q.id), ride: q.id, w: q.s, lo: Math.max(q.s, c.lo || 0), hi: Math.min(q.e - 10, c.hi || 1440), n: RIDE, m: RIDE, lead: 0, soon: 3 }); };
  for (const q of need) {
    const home = dom[T.home[q.id]];
    if (T.adj.main[q.id]) { const lo = home && Math.max(home.lo, q.s), hi = home && Math.min(home.hi, q.e - 10); if (home && lo <= hi) { if (home.w < lo || home.w > hi) { home.w = lo; home.soon = 3; } home.lo = lo; home.hi = hi; } else solo(q); continue; }
    const host = [home, dom[T.adj.host?.[q.id]]].find(c => c && c.w <= q.e - 25 && c.w + c.n - 20 >= q.s);
    if (host) { host.lo = Math.max(host.lo, q.s - host.n + 20); host.hi = Math.min(host.hi, q.e - 25); if (host.id !== T.home[q.id]) h[q.id] = host.id; } else solo(q);
  }
  for (const i of left) {
    const c = dom[i.id];
    if (begun.includes(i) && !c.soon) { if (i === here) { c.lo = c.hi = at(i); c.m = Math.max(c.m, t.min + 15 - at(i)); items.push(c); } if (i.tm !== i.tm0) o[i.id] = hm(at(i)); continue; } // where we are now stays put
    if (today && !cfg(i.id).lock) c.lo = Math.max(c.lo, Math.ceil(t.min / 5) * 5);
    items.push(c);
  }
  for (const c of items) if (c.ride && today) c.lo = Math.max(c.lo, Math.ceil(t.min / 5) * 5);
  if (items.some(c => c.lo > c.hi)) return null;
  let best = null, tries = 0; const n = items.length;
  const walk = (seq, end, used, cost) => {
    if (++tries > 6e4 || (best && cost >= best.cost)) return;
    if (seq.length === n) {
      // Latest each could start, then keep every stop as near its planned time as that allows.
      const L = []; for (let k = n - 1; k >= 0; k--) L[k] = k === n - 1 ? seq[k].hi : Math.min(seq[k].hi, L[k + 1] - seq[k + 1].lead - seq[k].m);
      let p = 0, sum = 0; const out = [];
      for (let k = 0; k < n; k++) { const c = seq[k], from = Math.max(c.lo, k ? p + c.lead : 0); if (from > L[k]) return; const s = Math.min(Math.max(c.w, from), L[k]); out.push([c, s]); p = s + c.m; if (s !== c.w) sum += Math.abs(s - c.w) * (c.soon || 1) + 12; }
      for (let a = 0; a < n; a++) for (let b = a + 1; b < n; b++) if (!seq[a].ride && !seq[b].ride && seq[a].w > seq[b].w) sum += 20;
      if (!best || sum < best.cost) best = { cost: sum, out }; return;
    }
    const rest = items.filter((_, k) => !(used & 1 << k)), cap = Math.min(...rest.map(c => c.hi));
    for (const c of rest.sort((a, b) => a.w - b.w)) { const s = Math.max(c.lo, end + (seq.length ? c.lead : 0)); if (s > c.hi || s > cap) continue; walk([...seq, c], s + c.m, used | 1 << items.indexOf(c), cost + Math.max(0, s - c.w)); }
  };
  walk([], 0, 0, 0); if (!best) return null;
  for (const [c, s] of best.out) if (c.ride) x[c.ride] = hm(s); else if (s !== c.w0) o[c.id] = hm(s);
  const v = { o, x, h }; return Object.values(v).some(q => Object.keys(q).length) ? v : { o: {}, x: {}, h: {}, plain: true };
}
// What changes for the family, in the order of the new day.
export function compare(d, v) {
  const was = Object.fromEntries(stops(d).map(i => [i.id, i])), all = stops(d).filter(i => !i.extra).map(i => ({ id: i.id, n: i.n, to: v.o[i.id] ? toMin(fmt(v.o[i.id])) : toMin(i.tm0) }));
  for (const [id, s] of Object.entries(v.x)) all.push({ id: own(id), n: T.B.find(b => b[1] === id)[2], to: mins(s) });
  const rows = all.sort((a, b) => a.to - b.to).map(r => ({ ...r, tm: fmt(hm(r.to)), from: was[r.id]?.tm || null })), gone = stops(d).filter(i => i.extra && !v.x[i.bk[0][0]]);
  return { rows, moved: rows.filter(r => r.tm !== r.from), gone, during: Object.entries(v.h).map(([id, at]) => [T.B.find(b => b[1] === id)[2], T.D[d - 1].i.find(i => i.id === at).n]) };
}
export const use = (d, v) => { const was = get('plan:' + d) || null; put('plan:' + d, v.plain ? null : { o: v.o, x: v.x, h: v.h }); const at = S.sh['plan:' + d].at; return () => { if (S.sh['plan:' + d].at !== at) return false; put('plan:' + d, was); return true; }; };
// "Keep the old one" is remembered for exactly these pass times, so nobody is asked twice.
const key = d => rides(d).map(x => x.id + x.s + x.e).join();
export const keep = d => put('fit:' + d, key(d));
export const kept = d => get('fit:' + d) === key(d);
// Changes whenever anything the new order depends on changes.
export const stamp = d => key(d) + JSON.stringify(get('plan:' + d) || 0) + stops(d).map(i => over(i.id) ? 1 : 0).join('');
