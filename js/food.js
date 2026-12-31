// Where to eat, one day at a time. The lists live in the locked plan.
import { esc } from './core.js';
let T = null;
export const useFood = t => { T = t; };
export const KINDS = ['Quick bite', 'Sit-down', 'Drinks'];
const day = d => T.food?.[d - 1];
const planned = d => new Set([...day(d).quick, ...day(d).sit].filter(p => p.inPlan).map(p => p.name));
const kindOf = (d, p, or) => day(d).areas.flatMap(a => a.places).find(q => q.name === p.name)?.type || or;
// The best of the day, with the ones in our plan first.
export const picks = (d, kind) => {
  const f = day(d), all = [...f.quick.map(p => ({ ...p, type: kindOf(d, p, KINDS[0]) })), ...f.sit.map(p => ({ ...p, type: kindOf(d, p, KINDS[1]) }))];
  return all.filter(p => !kind || p.type === kind).sort((a, b) => !!b.inPlan - !!a.inPlan);
};
// The area for a stop, or else the next one that day that has any.
export function areaAt(d, stops, id) {
  const l = day(d).areas, k = Math.max(0, stops.findIndex(i => i.id === id)), of = i => l.find(a => a.stops.includes(i.extra || i.id));
  return [...stops.slice(k), ...stops.slice(0, k).reverse()].map(of).find(Boolean) || l[0];
}
const place = (p, where, plan) => `<details class="pl"><summary><span><b>${esc(p.name)}</b><span class="s">${esc([where, p.type].filter(Boolean).join(', '))}</span></span>${plan ? '<span class="tag plan">In your plan</span>' : ''}</summary><div class="fo"><p><b>Get:</b> ${esc(p.get)}</p><p>${esc(p.why)}</p><p class="s">${esc(p.how)}</p></div></details>`;
export function list(d, kind, open) {
  const p = picks(d, kind), plan = p.filter(x => x.inPlan), rest = p.filter(x => !x.inPlan), mine = planned(d), row = x => place(x, x.where);
  const areas = day(d).areas.map(a => [a, a.places.filter(x => !kind || x.type === kind)]).filter(a => a[1].length);
  return `${p.length ? `<h3>${plan.length ? 'In your plan' : 'Top picks'}</h3>${(plan.length ? plan : rest).map(row).join('')}${plan.length && rest.length ? `<details class="fa"><summary>More good ones (${rest.length})</summary><div class="in">${rest.map(row).join('')}</div></details>` : ''}` : ''}
<h3>By area</h3>${areas.map(([a, l]) => `<details class="fa"${a === open ? ' open' : ''}><summary>${esc(a.area)} (${l.length})</summary><div class="in">${l.map(x => place(x, '', mine.has(x.name))).join('')}</div></details>`).join('') || '<p>None of these today.</p>'}`;
}
export const find = q => (T.food || []).flatMap((f, k) => f.areas.flatMap(a => a.places.filter(p => [p.name, p.get, p.why, p.type, a.area].join(' ').toLowerCase().includes(q)).map(p => place(p, `${T.D[k].w}, ${a.area}`, planned(k + 1).has(p.name)))));
