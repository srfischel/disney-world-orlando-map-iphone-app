import { $, esc, S, get, put, setMe, onChange, unlock, unlockSaved, setClock, now, toMin, fmt, span, ago, geo, onGeo, locate, metres, walk } from './core.js';
import { L as LIVE, weather, waits, waitFor, sky } from './live.js';
import { scene, duck, soften, landmark, scenery, drawTrail, BAND, TICK } from './scene.js';
import { sync, startSync } from './sync.js';
import * as photos from './photos.js';
import { mountMap } from './map.js';

let T, PK = {}, tab = 'today', day = 1, liveDay = 0, park = 'ep', mapF = 'next', pics = [], urls = {}, mapView = null;
const view = $('view'), sheetEl = $('sheet');
const buzz = n => { try { navigator.vibrate?.(n || 12); } catch { /* iPhone has no vibration */ } };
const art = (k, c = 'ar') => `<svg class="${c}" viewBox="0 0 120 120" aria-hidden="true">${soften(T.art[k])}</svg>`;
const has = k => !!get(k);

// ---- toast and bottom sheet ----
let tt;
function toast(t, label, f) {
  const e = $('toast'); clearTimeout(tt);
  e.innerHTML = `<span>${esc(t)}</span>${label ? `<button>${esc(label)}</button>` : '<i style="width:10px"></i>'}`;
  if (label) e.querySelector('button').onclick = () => { e.classList.remove('on'); f(); };
  e.classList.add('on'); tt = setTimeout(() => e.classList.remove('on'), label ? 6000 : 3000);
}
let sheetFn = null;
function sheet(html, fn) {
  $('body').innerHTML = html; sheetFn = fn || null; sheetEl.style.transform = '';
  if (!sheetEl.open) { sheetEl.showModal(); history.pushState({ sheet: 1 }, ''); } // Android's back button closes it
  sheetEl.scrollTop = 0;
}
let after = null; // what to do once the sheet has closed
const shut = f => { after = f || null; if (sheetEl.open) history.back(); };
addEventListener('popstate', () => { if (sheetEl.open) sheetEl.close(); else if (SUB[tab]) go('guide'); });
sheetEl.addEventListener('cancel', e => { e.preventDefault(); shut(); });
sheetEl.addEventListener('close', () => { sheetFn = null; const f = after; after = null; render(); f?.(); });
sheetEl.onclick = e => {
  if (e.target === sheetEl || e.target.closest('#shut')) return shut();
  sheetFn?.(e);
};
{
  const g = $('grab'); let y0 = null;
  g.onpointerdown = e => { y0 = e.clientY; g.setPointerCapture(e.pointerId); };
  g.onpointermove = e => { if (y0 !== null) sheetEl.style.transform = `translateY(${Math.max(0, e.clientY - y0)}px)`; };
  g.onpointerup = g.onpointercancel = e => { if (y0 === null) return; const d = e.clientY - y0; y0 = null; if (d > 90) shut(); else sheetEl.style.transform = ''; };
}

// ---- trip helpers ----
const stops = d => T.D[d - 1].i;
const stopById = id => T.D.flatMap(d => d.i).find(i => i.id === id);
const over = i => has('done:' + i.id) || has('skip:' + i.id);
const nextStop = d => stops(d).find(i => !over(i));
const booked = i => (i.bk || []).filter(b => get('time:' + b[0])).map(b => [get('time:' + b[0]), b[1]]);
const parkOf = i => T.at?.[i.id]?.k || null;
const spot = i => T.at?.[i.id]?.p || null;
const far = p => p && geo.pos ? metres(geo.pos, p) : null;
const mark = (id, k) => {
  const i = stopById(id); put(k + ':' + id, true); buzz(); if (k === 'done') cast(i);
  toast(k === 'done' ? `Done: ${i.n}` : `Skipped: ${i.n}`, 'Undo', () => { put(k + ':' + id, false); });
};
// On the wizarding day, finishing a stop taps a wand and sends up a swirl of gold.
function cast(i) {
  if (!/wizard/i.test(T.D[dayOf(i.id) - 1].t) && !/wizarding|^paris/i.test(i.n)) return;
  if (S.me.sun || matchMedia('(prefers-reduced-motion:reduce)').matches) return;
  document.querySelector('.cast')?.remove(); const e = document.createElement('div'); e.className = 'cast'; e.setAttribute('aria-hidden', 'true');
  e.innerHTML = '<img src="art/t-wand.webp" alt="">' + Array.from({ length: 30 }, (_, k) => { const t = k / 30, a = t * 14, w = 92 * (1 - t * .5) * (.3 + .7 * t); return `<i class="tw" style="--x:${(Math.cos(a) * w).toFixed(0)}px;--y:${(-30 - t * 300).toFixed(0)}px;--s:${10 + k * 7 % 12}px;animation-delay:${(.42 + t * .7).toFixed(2)}s"></i>`; }).join('');
  document.body.append(e); setTimeout(() => e.remove(), 2700);
}
const undo = id => { for (const k of ['done:', 'skip:']) if (has(k + id)) put(k + id, false); };
const view1 = () => T.views.find(v => v[0] === S.me.who) || null; // whose picks to show; null is everyone
const whoBar = () => `<div class="seg" role="group" aria-label="Whose picks to show">${[['', 'Everyone'], ...T.views].map(v => `<button data-who="${v[0]}" class="${v[0] === (S.me.who || '') ? 'on' : ''}" aria-pressed="${v[0] === (S.me.who || '')}">${esc(v[1])}</button>`).join('')}</div>`;
const picks = i => {
  const w = T.W[i.id]; if (!w) return '';
  const vs = view1() ? [view1()] : [...T.views].sort((a, b) => (b[1] === S.me.name) - (a[1] === S.me.name));
  return `<div class="picks">${vs.map(v => `<div class="pk-${v[0]}">${duck(T.people.indexOf(v[1]), 40)}<p><span>${esc(v[1])}'s pick</span><b>${esc(w[v[2]])}</b>${esc(w[v[2] + 1])}</p></div>`).join('')}</div>`;
};
// Every stop says what kind it is: Must-do or Optional, plus Pass or Reserved when there's one.
// Meals, travel and hotel stops aren't things you'd skip, so they never say Optional.
const tags = i => { const t = `${i.m ? '<span class="tag must">Must-do</span>' : T.M[i.id]?.length > 2 ? '<span class="tag opt">Optional</span>' : ''}${i.bk ? '<span class="tag pass">Pass</span>' : ''}${i.rs ? '<span class="tag res">Reserved</span>' : ''}`; return t && `<span class="tags">${t}</span>`; };
const passLine = i => !i.bk ? '' : `<p class="passes">${i.bk.map(b => { const t = get('time:' + b[0]); return `<span><b>${esc(b[1])}</b> ${t ? `pass at ${fmt(t)}` : T.B.find(x => x[1] === b[0])?.[5] ? 'pass, book it that day' : 'pass, no time yet'}</span>`; }).join('')}</p>`;
function when(i) {
  const t = now(); if (t.day !== day) return i.tm;
  const m = toMin(i.tm); if (m === null) return i.tm;
  const d = m - t.min;
  return d > 0 ? `${i.tm}, in ${span(d)}` : d > -20 ? `${i.tm}, now` : `${i.tm}, passed`;
}

// Running late: the latest stop that has already started, if it isn't the next one on the list.
function behind() {
  const t = now(); if (t.day !== day) return null;
  const n = nextStop(day), cur = stops(day).filter(i => !over(i) && toMin(i.tm) !== null && toMin(i.tm) <= t.min).pop();
  return cur && n && cur !== n ? cur : null;
}
function catchUp(id) {
  const a = stops(day), ids = a.slice(0, a.findIndex(i => i.id === id)).filter(i => !over(i)).map(i => i.id);
  ids.forEach(i => put('skip:' + i, true)); buzz();
  toast('Caught up', 'Undo', () => ids.forEach(i => put('skip:' + i, false)));
}

// ---- Today ----
const sunBtn = () => `<button class="sun" data-sun="1" aria-pressed="${!!S.me.sun}"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M5 19l2-2M17 7l2-2"/></svg>${S.me.sun ? 'Show art' : 'Bright sun'}</button>`;
function today() {
  const d = T.D[day - 1], a = stops(day), n = nextStop(day), t = now(), wx = LIVE.wx?.days[dateOf(day)], k = a.filter(over).length;
  const until = 1 - t.day, late1 = behind(), dist = n && far(spot(n));
  const nowWx = t.day === day && LIVE.wx && Date.now() - LIVE.wx.at < 72e5;
  const night = matchMedia('(prefers-color-scheme:dark)').matches || (t.day === day && (t.min >= 1080 || t.min < 360));
  const here = parkOf(n || a.at(-1)) || parkOf(a.find(parkOf) || {}) || (a.at(-1).ic === 'plane' ? 'fly' : 'hotel');
  const pic = scene({ night, park: here, marks: a.map(i => has('done:' + i.id) ? 'done' : has('skip:' + i.id) ? 'skip' : ''), at: n ? a.indexOf(n) : a.length - 1 });
  view.innerHTML = `<header id="hero" class="${night ? 'night' : ''}" style="--band:${BAND[night ? 'night' : 'day']}"><div class="band">
<div id="days" role="group" aria-label="Days">${T.D.map((q, i) => `<button data-day="${i + 1}" class="${i + 1 === day ? 'on' : ''}" aria-pressed="${i + 1 === day}" aria-label="${q.w}, ${T.NM[i]}"><small>${q.w.slice(0, 3)}</small>${+dateOf(i + 1).slice(-2)}</button>`).join('')}</div>
<div class="hd"><h1>${esc(T.NM[day - 1])}</h1>${wx ? `<button class="wx" data-wx="1" aria-label="Weather">${nowWx ? `<b>${LIVE.wx.now[0]}°</b>` : `<b>${wx.hi}°</b>`}<span>${wx.rain >= 30 ? `${wx.rain}% rain` : sky(wx.code)}</span></button>` : '<i></i>'}
<p>${k ? `${k} of ${a.length} finished` : esc(d.t)}${until > 0 ? `, ${until} ${until === 1 ? 'day' : 'days'} to go` : ''}</p>${sunBtn()}</div></div>${pic}</header>
<div class="page">${n ? `<section id="card"><div class="top"><p class="tm">${esc(when(n))}</p><button class="whole" data-whole="1">Whole day<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v15M6 13l6 6 6-6"/></svg></button></div><button class="x" data-stop="${n.id}"><h2>${esc(n.n)}</h2>${tags(n)}</button><div class="ds"><p id="ds">${esc(n.b)}</p><button data-more="1" hidden>More</button></div>${passLine(n)}
${n.pf || (dist !== null && dist !== undefined) ? `<p class="s">${[n.pf ? 'Bathroom first.' : '', dist !== null && dist !== undefined ? `It's ${walk(dist)}.` : ''].join(' ')}</p>` : ''}
<div class="row"><button class="go" data-do="${n.id}">Done</button><button class="line" data-sk="${n.id}">Skip</button></div>
${late1 ? `<button class="wide" data-catch="${late1.id}">Running late? Jump to ${esc(late1.n)}</button>` : ''}
${T.W[n.id] ? whoBar() : ''}${picks(n)}</section>`
    : `<section id="card"><div class="top"><h2>That's the day</h2><button class="whole" data-whole="1">Whole day<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v15M6 13l6 6 6-6"/></svg></button></div></section>${tomorrow(d)}`}
${d.intro ? `<p class="note">${esc(d.intro)}</p>` : ''}
<h2 class="sech" id="whole">The whole day</h2>${a.some(i => T.W[i.id]) ? whoBar() : ''}${dirs(day)}</div>${trailMap(a, n)}
<div class="page">${tomorrow(d)}</div>`;
  drawTrail($('trail')); fitCard();
}
// How each day ends: when to leave tomorrow.
const tomorrow = d => { const t = d.n.replace(/^(Tomorrow:|The end\.)\s*/, ''); return `<section class="panel tmr"><h2>${/^Tomorrow/.test(d.n) ? 'Tomorrow' : 'The end'}</h2><p>${esc(t[0].toUpperCase() + t.slice(1))}</p></section>`; };
const dirs = d => { const g = T.go?.[d] || [], to = q => /Android/.test(navigator.userAgent) ? 'https://www.google.com/maps/dir/?api=1&destination=' + encodeURIComponent(q) : 'https://maps.apple.com/?daddr=' + encodeURIComponent(q); return g.length ? `<div class="dirs">${g.map(x => `<a href="${esc(to(x[1]))}" target="_blank" rel="noopener">Directions to ${esc(x[0])}</a>`).join('')}</div>` : ''; };
// Long descriptions stop at two lines with a More button, and the picture gives up some sky, so every button on the card shows.
function fitCard() {
  const p = $('ds'), pic = $('pic'), more = view.querySelector('[data-more]'); if (!pic) return;
  if (p) more.hidden = p.scrollHeight <= p.clientHeight + 2;
  pic.style.height = ''; const last = view.querySelector('#card .wide') || view.querySelector('#card .row'); if (!last || S.me.sun) return;
  const full = pic.offsetWidth * 230 / 390, past = e => e.getBoundingClientRect().bottom + view.scrollTop + 10 - view.getBoundingClientRect().bottom, seg = view.querySelector('#card .seg');
  let over = past(last); if (seg && full - past(seg) > 150) over = past(seg); // room to show the switch too
  if (over > 0) pic.style.height = (full - over < 46 ? 0 : full - over) + 'px'; // a full card on a small phone gives up the picture
  pic.classList.toggle('cut', over > 4);
  // keep the next stop and the ducks inside what's left of the picture
  const inn = pic.querySelector('.in'); inn.style.bottom = ''; const tops = [...pic.querySelectorAll('.mk.at,.wk')].map(e => e.getBoundingClientRect().top), gap = Math.min(...tops) - pic.getBoundingClientRect().top - 3; if (gap < 0) inn.style.bottom = gap + 'px';
}
// The day as one long painted path. Each stop is a landmark, with its words on a plain label.
function trailMap(a, n) {
  const magic = /wizard/i.test(T.D[day - 1].t), evening = i => { const m = toMin(i.tm); return m !== null ? m >= 1065 : /dark|dinner|evening|night|until/i.test(i.tm); }, from = a.findIndex(evening);
  const v1 = view1(), owlAt = a.length > 4 ? (day * 5 + 1) % (a.length - 2) + 1 : a.length - 1;
  return `<section id="trail" aria-label="Trail map of the day"><div class="sky${from < 0 ? ' dayonly' : ''}" aria-hidden="true"><i></i><i></i></div><svg id="road" aria-hidden="true"></svg>${a.map((i, q) => {
    const right = q % 2 === 1, m = T.M[i.id], late = from >= 0 && q >= from, l = landmark(i, q, late), b = booked(i).map(x => `${x[1]} at ${fmt(x[0])}`).join(', '), done = over(i), nx = i === n;
    return `<div class="st ${right ? 'r' : 'l'}${done ? ' over' : ''}${nx ? ' nx' : ''}${late ? ' late' : ''}">${scenery(q, right, owlAt, late, magic || /wizarding|^paris/i.test(i.n))}<button class="stop" data-stop="${i.id}"><span class="lm">${l ? `<img src="art/l-${l}.webp" alt="">` : art(i.ic, 'flat')}</span><span class="lab">${nx ? '<span class="nw">Next stop</span>' : ''}<span class="tm">${esc(i.tm)}</span><b>${esc(i.n)}</b>${m ? `<span class="ar1">${esc(m[0])}</span>` : ''}${v1 && T.W[i.id] ? `<span class="mn">${esc(v1[1])}: ${esc(T.W[i.id][v1[2]])}</span>` : m?.[1] ? `<span class="mn">Main: ${esc(m[1])}</span>` : ''}${tags(i)}${b ? `<span class="mn bkd">${esc(b)}</span>` : ''}${done ? `<span class="fin">${has('done:' + i.id) ? TICK + 'Finished' : 'Skipped'}</span>` : ''}</span></button>${nx ? `<span class="flock" aria-hidden="true">${[3, 2, 1, 0].map(k => duck(k, 34)).join('')}</span>` : has('done:' + i.id) ? `<i class="chk">${TICK}</i>` : ''}</div>`;
  }).join('')}${from < 0 ? '<div style="height:90px"></div>' : ''}<div class="finale" ${from < 0 ? 'hidden' : ''} aria-hidden="true"><img src="art/t-fw1.webp" alt=""><img src="art/t-fw2.webp" alt=""><img src="art/t-fw3.webp" alt=""></div></section>`;
}
const ICON = {
  b: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21v-7M12 14Q12 9 5 8M12 14q0-5 7-6M8 5L5 8l3 3M16 5l3 3-3 3"/></svg>',
  out: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12l8-7 8 7M6 11v9h12v-9M10 20v-5h4v5"/></svg>',
  wc: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3q6 7 6 11a6 6 0 01-12 0q0-4 6-11zM9 14q0 3 3 3"/></svg>',
  food: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 3v18M4 3v5q0 3 3 3t3-3V3M17 21V3q-4 3-4 10h4"/></svg>',
  sit: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9h16M4 13h16M6 13v7M18 13v7M6 9V5M18 9V5"/></svg>'
};
// The five things you need when you're tired. Always on screen on Today, and inside every stop.
const HELP = [['Bathroom', 'Bathroom', ICON.wc], ['Eat', 'Food', ICON.food], ['Sit', 'Rest', ICON.sit], ['alt', 'Plan B', ICON.b], ['bail', 'Bail out', ICON.out]];
const helpBar = id => `<div class="hbar" role="group" aria-label="Help">${HELP.map(h => `<button data-h="${h[0]}" ${id ? `data-for="${id}"` : ''} class="h-${h[0]}">${h[2]}<span>${h[1]}</span></button>`).join('')}</div>`;
const dayOf = id => T.D.findIndex(d => d.i.some(i => i.id === id)) + 1;
const nowStop = () => behind() || nextStop(day) || stops(day).at(-1);
// Best answers for a stop, closest stops in the same park first.
function near(k, i) {
  const a = stops(dayOf(i.id)), n = a.indexOf(i);
  return a.map((s, q) => ({ s, g: Math.abs(q - n) + (q > n ? .4 : 0) })).filter(q => q.s.x?.[k]).sort((p, q) => (parkOf(p.s) !== parkOf(i)) - (parkOf(q.s) !== parkOf(i)) || p.g - q.g).map(q => ({ s: q.s, t: q.s.x[k] })).filter((x, q, l) => l.findIndex(y => y.t === x.t) === q);
}
function help(k, id) {
  const i = id ? stopById(id) : nowStop(), dn = dayOf(i.id), back1 = id ? `<button class="back" data-b="1"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>${esc(i.n)}</button>` : '';
  if (k === 'bail') return bail(dn, back1, id);
  if (k === 'alt') return planB(i, dn, back1, id);
  const l = near(k, i).slice(0, 3), mk = parkOf(i), F = { Bathroom: ['Best bathroom', 'wc', 'bathrooms'], Eat: ['Food', 'food', 'food'], Sit: ['Where to rest', 'sit', 'places to rest'] }[k];
  const own = l[0]?.s === i, none = { Bathroom: 'Nothing saved for today. Any hotel or airport bathroom will do.', Eat: 'Nothing saved for today.', Sit: 'Sit right where you are. Nothing today can\'t wait.' }[k];
  sheet(`${back1}<h2>${F[0]}</h2><p class="s">For ${esc(i.n)}</p>${l.length ? `<div class="box best">${own ? '' : `<b>Closest, at ${esc(l[0].s.n)}</b>`}<p>${esc(l[0].t)}</p></div>` : `<p>${none}</p>`}
${mk ? `<div class="row"><button class="go" data-map="${F[1]}">See all ${F[2]} on the map</button></div>` : ''}${l.length > 1 ? `<h3>Also today</h3><dl>${l.slice(1).map(x => `<dt>${esc(x.s.n)}</dt><dd>${esc(x.t)}</dd>`).join('')}</dl>` : ''}`, e => {
    const b = e.target.closest('button')?.dataset; if (!b) return;
    if (b.b) openStop(id);
    if (b.map) { park = mk; mapF = b.map; shut(() => go('map')); }
  });
}
function planB(i, dn, back1, id) {
  const a = stops(dn), live = i === nowStop() && dn === day, late1 = live && behind(), after1 = a.slice(a.indexOf(i) + 1).find(s => !over(s));
  const keep = a.slice(a.indexOf(i)).filter(s => !over(s) && (s.m || s.rs || booked(s).length)).slice(0, 4), jump = late1 && nextStop(day) !== late1 ? late1 : null;
  const tips = T.SX.flatMap(g => g[1]).filter(t => /^(Split up on purpose|Pick a meeting spot)$/.test(t[0]));
  sheet(`${back1}<h2>Plan B</h2><p class="a">${esc(i.n)}</p><div class="box pb">${esc(i.alt || 'No backup needed. If you\'re done, skip it and go rest.')}</div>
<h3>Running late</h3>${keep.length ? `<p>Skip what you like, but keep ${keep.length > 1 ? 'these' : 'this'}:</p><ul>${keep.map(s => `<li><b>${esc(s.tm)}</b> ${esc(s.n)}${booked(s).length ? `, ${booked(s).map(x => `${esc(x[1])} at ${fmt(x[0])}`).join(', ')}` : ''}</li>`).join('')}</ul>` : '<p>Nothing left today has to happen. Go slowly.</p>'}
${jump ? `<div class="row"><button class="go" data-j="${jump.id}">Jump to ${esc(jump.n)}</button></div>` : after1 && !over(i) ? `<div class="row"><button class="line" data-sk="${i.id}">Skip this. Next is ${esc(after1.n)}</button></div>` : ''}
${parkOf(i) ? `<h3>Splitting up</h3><p>Passes belong to each person, so everyone's still work.</p>${picks(i)}${tips.map(tip).join('')}<div class="row"><button class="go" data-spot="1">Set a meeting spot</button></div>` : ''}`, e => {
    const b = e.target.closest('button')?.dataset; if (!b) return;
    if (b.b) openStop(id);
    if (b.sk) { mark(b.sk, 'skip'); shut(); }
    if (b.j) { catchUp(b.j); shut(); }
    if (b.spot) setMeet();
  });
}
// Every park stop gets a bathroom, food, a seat, a secret and a tip. When a stop has none of its own, use the closest one or the guide's.
function fill(i) {
  const x = i.x || {}, out = {}, k = parkOf(i); if (!k) return out;
  for (const q of ['Bathroom', 'Eat', 'Sit']) if (!x[q]) { const n = near(q, i)[0]; if (n && parkOf(n.s) === k) out[q] = [`${T.LB[q]}, near ${n.s.n}`, n.t]; }
  const at = stops(dayOf(i.id)).indexOf(i), pool = re => T.SX.filter(g => re.test(g[0])).flatMap(g => g[1]);
  if (!x.Secret && !x['Look for']) { const full = { is: 'Islands of Adventure', eu: 'Epic Universe' }[k] || T.P[k], l = pool(/^Secrets/).filter(t => t[0].split(',')[0] === full || t[0].split(',')[0] === T.P[k]); if (l.length) out.Secret = [`Secret in this park`, l[at % l.length][1]]; }
  if (!x.Tip) { const l = pool(/^(Feet and body|Food and water|Phone survival)$/); if (l.length) { const t = l[(at * 3 + dayOf(i.id)) % l.length]; out.Tip = ['Good to know', `${t[0]}. ${t[1]}`]; } }
  return out;
}
const dateOf = d => new Date(Date.parse(T.start) + (d - 1) * 864e5).toISOString().slice(0, 10);

function openStop(id) {
  const i = stopById(id), x = i.x || {}, m = T.M[id], p = spot(i), fx = fill(i), order = [...Object.keys(x).filter(k => k.startsWith('Team')), 'Look for', 'Secret', 'Eat', 'Ride', 'Bathroom', 'Sit', 'Tip'];
  sheet(`<p class="tm">${esc(i.tm)}${m ? ' · ' + esc(m[0]) : ''}</p><h2>${esc(i.n)}</h2>${tags(i)}<p>${esc(i.b)}</p>${passLine(i)}${m?.[1] ? `<p><b>Main thing:</b> ${esc(m[1])}</p>` : ''}
<div class="row">${over(i) ? `<button class="line" data-un="${id}">Put it back</button>` : `<button class="go" data-do="${id}">Done</button><button class="line" data-sk="${id}">Skip</button>`}</div>
${i.alt ? `<div class="box pb"><b>Plan B</b><br>${esc(i.alt)}</div>` : ''}${picks(i)}
<dl>${order.filter(k => x[k] || fx[k]).map(k => x[k] ? `<dt>${esc(T.LB[k] || k)}</dt><dd>${esc(x[k])}</dd>` : `<dt>${esc(fx[k][0])}</dt><dd>${esc(fx[k][1])}</dd>`).join('')}</dl>
<div class="row even">${p ? `<button data-show="${id}">Show on map</button>` : ''}<button data-snap="${id}">Add a photo</button></div>${helpBar(id)}`, e => {
    const b = e.target.closest('button')?.dataset; if (!b) return;
    if (b.do || b.sk || b.un) { if (b.un) undo(id); else mark(id, b.do ? 'done' : 'skip'); shut(); }
    if (b.show) { park = parkOf(i); mapF = 'next'; shut(() => { mapView = { focus: p }; go('map'); }); }
    if (b.h) help(b.h, id);
    if (b.snap) shut(() => { go('memories'); addPhoto(id); });
  });
}
function openWeather() {
  const w = LIVE.wx.days[dateOf(day)], c = now();
  sheet(`<h2>${esc(T.D[day - 1].w)}</h2><p class="s">Forecast for the parks, updated ${ago(LIVE.wx.at)}${day - c.day > 6 ? '. This far out, it will change' : ''}.</p>${w.h.filter(h => h[0] >= 7 && h[0] <= 22).map(h => `<div class="it two"><span><b>${h[0] % 12 || 12} ${h[0] < 12 ? 'AM' : 'PM'}</b><span class="s">${sky(h[3])}${h[2] >= 20 ? `, ${h[2]}% rain` : ''}</span></span><span class="n big">${h[1]}°</span></div>`).join('')}`);
}
function bail(dn = day, back1 = '', id = null) {
  const b = T.BO[dn];
  if (!b) return sheet(`${back1}<h2>Bail out</h2><p>No park today. Go lie down.</p>`, e => { if (e.target.closest('[data-b]')) openStop(id); });
  sheet(`${back1}<h2>Bail out</h2><p>No reasons needed. Your ticket gets you back in the same day.</p><div class="row" style="grid-template-columns:1fr"><button class="go" data-tell="1">Tell the family I'm heading out</button></div><dl><dt>Right now</dt><dd>Tell the family. Go to the bathroom. Order the car while you walk.</dd><dt>Where to get picked up</dt><dd>${esc(b.p)}</dd><dt>Best time to go</dt><dd>${esc(b.w)}</dd><dt>If you're coming back</dt><dd>${esc(b.b)}</dd><dt>If you feel faint or unwell</dt><dd>Sit down and tell the nearest employee before you try to leave. First Aid can come to you. Nobody unwell rides back alone.</dd><dt>Everyone else</dt><dd>Keep going. Passes belong to each person, so theirs still work.</dd></dl>`, async e => {
    if (e.target.closest('[data-b]')) return openStop(id);
    if (!e.target.closest('[data-tell]')) return;
    if (S.me.name) status('Heading out');
    if (sync.state === 'on' && S.me.name) { toast('They\'ll see it in the Family tab.'); shut(); return; }
    // Not connected, so fall back to a normal text message.
    const text = 'Heading out. You all keep going, I\'ll text when I\'m back at the hotel.';
    try { if (navigator.share) await navigator.share({ text }); else { await navigator.clipboard.writeText(text); toast('Message copied. Paste it in your group chat.'); } } catch { /* closed the share screen */ }
  });
}

// ---- Rides ----
const rideName = r => r[3];
function rides() {
  const pi = PK[park], w = LIVE.wait[park], mins = w ? (Date.now() - w.at) / 6e4 : 0, old = mins > 20, gone = mins > 720, bad = LIVE.err['wait-' + park];
  const list = T.R.filter(r => r[1] === park).map(r => ({ r, w: waitFor(park, rideName(r)) }))
    .sort((a, b) => (!!S.me.fav[b.r[0]] - !!S.me.fav[a.r[0]]) || (!!S.me.rode[a.r[0]] - !!S.me.rode[b.r[0]]) || a.r[2] - b.r[2]);
  const LEVEL = ['Don\'t leave without it', 'If the line\'s short', 'For the thrill people'];
  const say = q => !q || gone ? '' : q.st === 'OPERATING' ? (q.min === null ? 'Open' : `${old ? '<small>was</small> ' : ''}<span class="big">${q.min}</span> min`) : q.st === 'DOWN' ? 'Down' : q.st === 'REFURBISHMENT' ? 'Closed for work' : 'Closed';
  const why = navigator.onLine === false ? 'You have no signal.' : bad ? 'New ones won\'t load right now.' : 'Getting new ones.';
  const age = !w ? (bad || navigator.onLine === false ? `<p class="stale">${navigator.onLine === false ? 'No signal, and no waits saved for this park yet.' : 'Waits won\'t load right now.'} Check the park's own app.</p>` : `<p class="s">${pi?.wiki ? 'Loading waits' : 'No live waits for this park. Check the park\'s own app.'}</p>`)
    : gone ? `<p class="stale"><b>The last waits are from ${ago(w.at)}.</b> Too old to trust, so they're hidden. ${why}</p>`
    : old ? `<p class="stale"><b>These waits are ${span(Math.round(mins))} old.</b> ${why} Check the park's own app before you walk over.</p>`
    : `<p class="s">Waits updated ${ago(w.at)}, from ThemeParks.wiki</p>`;
  view.innerHTML = `<div class="pad"><h1>Rides</h1><div class="chips">${Object.entries(T.P).map(([k, v]) => `<button data-park="${k}" class="${k === park ? 'on' : ''}" aria-pressed="${k === park}">${esc(v)}</button>`).join('')}</div>
${age}${LEVEL.map((h, lv) => { const li = list.filter(x => x.r[2] === lv + 1); return li.length ? `<h2 class="sech">${h}</h2><div class="list${old ? ' faded' : ''}">${li.map(({ r, w: q }) => `<button class="it two${S.me.rode[r[0]] ? ' done' : ''}" data-ride="${r[0]}"><span><b>${S.me.fav[r[0]] ? '★ ' : ''}${esc(r[3])}</b><span class="s">${esc(r[4])}</span></span><span class="n a">${say(q)}</span></button>`).join('')}</div>` : ''; }).join('')}
<button class="wide" data-go="passes">Passes and booked times</button></div>`;
  const on = view.querySelector('.chips .on'); on.parentNode.scrollLeft = on.offsetLeft - (on.parentNode.clientWidth - on.offsetWidth) / 2;
  waits(park, pi?.wiki).then(x => x && tab === 'rides' && render());
}

// ---- Passes ----
const back = '<button class="back" data-go="guide"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>Guide</button>';
function passes() {
  const sum = T.prices.reduce((a, p) => a + p[1] * p[2], 0);
  view.innerHTML = `<div class="pad">${back}<h1>Passes</h1><p>Type in each time after you book. It shows up on that stop.</p>
${T.steps ? `<section class="panel steps"><h2>Booking, step by step</h2>${T.steps.map(x => `<details><summary>${esc(x[0])}</summary><ol>${x[1].map(q => `<li>${esc(q)}</li>`).join('')}</ol></details>`).join('')}</section>` : ''}
<div class="row even"><button data-send="1">Send our times</button><button data-paste="1">Add from a message</button></div>
${T.prices.map(p => { const l = T.B.filter(b => T.book[b[1]]?.[0] === p[0]); return `<section class="panel"><div class="ph2"><h2>${esc(p[0])}</h2><b>$${p[1]} each</b></div><p class="s">${esc(p[3])}</p><p><b>Book ${esc(T.book[l.find(b => !b[5])[1]][1])}</b></p>${l.map(b => `<label class="ck t"><span><b>${esc(b[2])}</b><span class="s">${esc(b[3])}${b[5] ? ` Book it ${esc(T.book[b[1]][1])}.` : ''}</span></span><input type="time" id="t-${b[1]}" data-time="${b[1]}" value="${esc(get('time:' + b[1]) || '')}"></label>`).join('')}</section>`; }).join('')}
<p class="note">All five for four people: about $${sum} before tax.</p>
<section class="panel"><h2>Universal</h2>${T.notes.map(x => `<div class="tip"><b>${esc(x[0])}</b>${esc(x[1])}</div>`).join('')}</section></div>`;
}
// Booked times can travel by text message too, for when family sharing is off.
async function sendTimes() {
  const l = T.B.filter(b => get('time:' + b[1])); if (!l.length) return toast('No times yet. Type them in first.');
  const text = 'Our pass times\n' + l.map(b => `${T.D[b[4] - 1].w.slice(0, 3)} ${fmt(get('time:' + b[1]))} ${b[2]}`).join('\n') + '\n\nCopy this whole message into the app, under Guide, Passes, Add from a message.\n' + l.map(b => b[1] + '=' + get('time:' + b[1]).replace(':', '')).join(',');
  try { if (navigator.share) await navigator.share({ text }); else { await navigator.clipboard.writeText(text); toast('Copied. Paste it in your group chat.'); } } catch { /* closed the share screen */ }
}
function pasteTimes() {
  sheet('<h2>Add times</h2><p>Paste the whole message, last line included.</p><textarea id="pt" rows="5" aria-label="Paste the message"></textarea><div class="row"><button class="go" data-add="1">Add them</button></div>', e => {
    if (!e.target.closest('[data-add]')) return; let n = 0;
    for (const m of $('pt').value.matchAll(/(d\d-\d+)=([01]\d|2[0-3])([0-5]\d)/g)) if (T.B.some(b => b[1] === m[1])) { put('time:' + m[1], m[2] + ':' + m[3]); n++; }
    if (!n) return toast('No times found. Paste the whole message.'); shut(); toast(`Added ${n} ${n === 1 ? 'time' : 'times'}`);
  });
}
function openRide(id) {
  const r = T.R.find(q => q[0] === id), f = !!S.me.fav[id], o = !!S.me.rode[id];
  sheet(`<p class="a">${esc(T.P[r[1]])} · ${['Don\'t leave without it', 'If the line\'s short', 'For the thrill people'][r[2] - 1]}</p><h2>${esc(r[3])}</h2><p>${esc(r[4])}</p><div class="row even"><button class="go" data-r="rode">${o ? 'Haven\'t ridden it' : 'Rode it'}</button><button data-r="fav">${f ? 'Remove star' : 'Star it'}</button></div>`, e => {
    const k = e.target.closest('[data-r]')?.dataset.r; if (!k) return;
    setMe(k, { ...S.me[k], [id]: !S.me[k][id] }); buzz(); shut();
  });
}

// ---- Family ----
const status = st => put('m:' + S.me.dev, { name: S.me.name, st });
function family() {
  if (!S.me.name) {
    view.innerHTML = `<div class="pad"><h1>Who's this?</h1><p class="s">So the others know whose phone it is.</p><div class="who">${T.people.map(p => `<button data-name="${esc(p)}">${duck(T.people.indexOf(p), 58)}<b>${esc(p)}</b></button>`).join('')}</div></div>`; return;
  }
  const mem = Object.entries(S.sh).filter(([k, e]) => k.startsWith('m:') && e.v).sort((a, b) => b[1].at - a[1].at), meet = get('meet');
  const seen = {}, people = mem.filter(([, e]) => !seen[e.v.name] && (seen[e.v.name] = 1));
  const log = Object.entries(S.sh).filter(([k, e]) => /^(done|skip|time):/.test(k) && e.v && e.by).sort((a, b) => b[1].at - a[1].at).slice(0, 8);
  const line = ([k, e]) => { const [q, id] = k.split(':'); return q === 'time' ? `booked ${T.B.find(b => b[1] === id)?.[2]} for ${fmt(e.v)}` : `${q === 'done' ? 'finished' : 'skipped'} ${stopById(id)?.n}`; };
  view.innerHTML = `<div class="pad"><h1>Family</h1><p class="s">${{ on: 'Up to date.', connecting: 'Connecting.', offline: 'No signal. Changes will send when you\'re back.', off: 'Sharing isn\'t switched on yet, so this is only on your phone.', error: 'Can\'t reach the family right now. Trying again.' }[sync.state]}</p>
<div class="meet">${meet ? `<p><b>Meet here${meet.tm ? ` at ${fmt(meet.tm)}` : ''}</b></p><h2 style="margin:4px 0">${esc(meet.n)}</h2><p>${esc(S.sh.meet.by)} set this ${ago(S.sh.meet.at)}${far(meet.p) !== null ? `. ${walk(far(meet.p))} for you` : ''}</p>` : '<h2>No meeting spot</h2><p>Pick one when you split up, for when texts don\'t send.</p>'}</div>
<div class="row even"><button class="go" data-meet="1">${meet ? 'Change it' : 'Set a spot'}</button>${meet ? '<button data-unmeet="1">Clear it</button>' : ''}${meet?.p ? '<button data-meetmap="1">Show on map</button>' : ''}</div>
<h3 style="margin-top:26px">Tell everyone</h3><div class="chips wrap">${['All good', 'On my way', 'Need a break', 'Running late', 'Heading out'].map(x => `<button data-st="${x}" class="${get('m:' + S.me.dev)?.st === x ? 'on' : ''}">${x}</button>`).join('')}</div>
<div class="who">${people.map(([, e]) => `<div>${duck(Math.max(0, T.people.indexOf(e.v.name)), 48)}<b>${esc(e.v.name)}${e.v.name === S.me.name ? ' (you)' : ''}</b>${esc(e.v.st || 'Joined')}<br><span class="s">${ago(e.at)}</span></div>`).join('')}</div>
${log.length ? `<h3 style="margin-top:26px">Lately</h3>${log.map(x => `<div class="it two"><span><b>${esc(x[1].by)}</b>${esc(line(x))}</span><span class="s n">${ago(x[1].at)}</span></div>`).join('')}` : ''}
<p style="margin-top:22px"><button data-rename="1">Not ${esc(S.me.name)}?</button></p></div>`;
}
function setMeet() {
  const opts = stops(day).filter(i => T.M[i.id]).map(i => [i.n, spot(i)]);
  sheet(`<h2>Meet where?</h2><label style="display:block;margin:12px 0"><b>Time, if you want one</b><input type="time" id="mt"></label>${geo.pos ? '<button class="it two" data-i="me"><b>Right where I am</b><span class="s">Shares this one spot</span></button>' : ''}${opts.map((o, i) => `<button class="it two" data-i="${i}"><b>${esc(o[0])}</b><span class="n s">${far(o[1]) !== null ? walk(far(o[1])) : ''}</span></button>`).join('')}<form id="mf" class="row"><input type="text" id="mn" placeholder="Or type a place" aria-label="Type a place" maxlength="60"><button class="go">Set</button></form>`, e => {
    const i = e.target.closest('[data-i]')?.dataset.i; if (!i) return;
    done(...(i === 'me' ? [`${S.me.name}'s spot`, [...geo.pos]] : opts[i]));
  });
  const done = (n, p) => { put('meet', { n, p: p ? { a: p[0], o: p[1] } : null, tm: $('mt').value || null }); buzz(); shut(); };
  $('mf').onsubmit = e => { e.preventDefault(); const n = $('mn').value.trim(); if (n) done(n, null); };
}

// ---- Memories ----
const url = p => urls[p.id] ||= URL.createObjectURL(new Blob([p.buf], { type: 'image/jpeg' }));
let snapFor = null;
function memories() {
  view.innerHTML = `<div class="pad">${back}<h1>Memories</h1><p class="s">Photos you add stay on this phone. Keep the originals in your camera roll.</p><label class="go"><span>Add photos</span><input type="file" id="pf" accept="image/*" multiple></label>
${T.D.map((d, i) => { const l = pics.filter(p => p.day === i + 1); return l.length ? `<h2 style="margin-top:26px">${esc(d.t)}</h2><p class="s">${esc(d.w)}, ${esc(T.NM[i])}</p><div class="ph">${l.map(p => `<button data-pic="${p.id}"><img src="${url(p)}" alt="${esc(p.cap || 'Photo from ' + d.w)}"></button>`).join('')}</div>` : ''; }).join('') || ''}${pics.length ? '' : '<div class="box"><b>Nothing here yet</b><br>Add one from any stop and it lands under that day.</div>'}</div>`;
  $('pf').onchange = async e => {
    const files = [...e.target.files], id = snapFor; snapFor = null; let bad = 0;
    for (const f of files) try {
      const p = { id: crypto.randomUUID(), day: id ? T.D.findIndex(d => d.i.some(i => i.id === id)) + 1 : day, stop: id || nextStop(day)?.id || null, cap: '', at: Date.now(), buf: await photos.shrink(f) };
      await photos.put(p); pics.push(p);
    } catch { bad++; }
    if (bad) toast(`${bad} ${bad === 1 ? 'photo' : 'photos'} couldn't be saved. Your phone may be low on space.`); else if (files.length) toast('Saved');
    if (tab === 'memories') memories();
  };
}
const addPhoto = id => { snapFor = id; toast(`Adding to ${stopById(id).n}`, 'Choose', () => $('pf')?.click()); };
function openPic(id) {
  const p = pics.find(x => x.id === id), st = p.stop && stopById(p.stop); let sure = false;
  sheet(`<h2>${esc(st?.n || T.D[p.day - 1].t)}</h2><img class="full" src="${url(p)}" alt="${esc(p.cap || 'Your photo')}"><input type="text" id="cap" placeholder="Add a caption" aria-label="Caption" maxlength="140" value="${esc(p.cap)}"><div class="row even"><button class="go" data-p="share">Share</button><button data-p="del">Delete</button></div>`, async e => {
    const b = e.target.closest('[data-p]'); if (!b) return;
    if (b.dataset.p === 'share') { const f = new File([p.buf], 'memory.jpg', { type: 'image/jpeg' }); try { if (navigator.canShare?.({ files: [f] })) await navigator.share({ files: [f], text: p.cap || undefined }); else toast('Sharing isn\'t available here.'); } catch { /* closed */ } return; }
    if (!sure) { sure = true; b.textContent = 'Tap again to delete'; return; }
    await photos.del(id); pics = pics.filter(x => x !== p); URL.revokeObjectURL(urls[id]); delete urls[id]; shut();
  });
  $('cap').onchange = e => { p.cap = e.target.value.trim(); photos.put(p); };
}

// ---- Guide, packing, passport, search ----
let ask = '';
const ticked = l => l.filter(x => S.me.pack[x[0]]).length;
const preList = () => T.pre.map((t, i) => ['pre' + i, t]);
function guide() {
  const pk = packList().flatMap(k => k[1]), pr = preList(), auto = T.B.filter(b => !b[5]);
  const tile = (k, n, ic, sub) => `<button data-open="${k}"><img src="art/g-${ic}.webp" alt=""><b>${n}</b><span class="s">${sub}</span></button>`;
  const home = `<div class="tiles">${tile('pack', 'Packing list', 'pack', `${ticked(pk)} of ${pk.length} packed`)}${tile('passes', 'Passes', 'passes', `${auto.filter(b => get('time:' + b[1])).length} of ${auto.length} booked`)}${tile('pass', 'World Showcase', 'world', `${Object.values(S.me.pass).filter(Boolean).length} of ${T.C.length} stamped`)}${tile('pre', 'Before you go', 'plane', `${ticked(pr)} of ${pr.length} done`)}</div><button class="mem" data-open="memories"><img src="art/g-mem.webp" alt=""><span><b>Memories</b><span class="s">${pics.length ? `${pics.length} ${pics.length === 1 ? 'photo' : 'photos'}` : 'Your photos, day by day'}</span></span></button><h2 class="sech">Good to know</h2><div class="list">${T.SX.map(g => `<details><summary>${esc(g[0])}</summary>${g[1].map(tip).join('')}</details>`).join('')}</div>`;
  const find = () => {
    const q = ask.trim().toLowerCase(); if (q.length < 2) return home;
    const hit = a => a.join(' ').toLowerCase().includes(q);
    const st = T.D.flatMap(d => d.i.flatMap(i => { const w = T.W[i.id] || [], e = [['', i.b], ['Plan B: ', i.alt || ''], ...Object.entries(i.x || {}).map(([k, v]) => [(T.LB[k] || k) + ': ', v]), ...T.views.map(v => [v[1] + ': ', w.length ? w[v[2]] + '. ' + w[v[2] + 1] : ''])], h = e.find(x => x[1].toLowerCase().includes(q)); return h || i.n.toLowerCase().includes(q) ? [[i, d, h ? h[0] + h[1] : i.b]] : []; })).slice(0, 14);
    const tp = T.SX.flatMap(g => g[1].map(t => [...t, g[0]])).filter(hit).slice(0, 20), rd = T.R.filter(r => hit([r[3], r[4]]));
    return `<div class="list res">${(st.map(([i, d, t]) => `<button class="it two" data-stop="${i.id}"><span><b>${esc(i.n)}</b>${esc(t)}</span><span class="n s">${esc(d.w.slice(0, 3))}</span></button>`).join('') + rd.map(r => tip([r[3], r[4]])).join('') + tp.map(tip).join('')) || '<p>Nothing for that. Try a shorter word.</p>'}</div>`;
  };
  view.innerHTML = `<div class="pad"><h1>Guide</h1><input type="search" id="q" placeholder="Search: blister, water, castle" aria-label="Search everything" value="${esc(ask)}"><div id="res">${find()}</div></div>`;
  $('q').oninput = () => { ask = $('q').value; $('res').innerHTML = find(); };
}
const tip = t => `<div class="tip"><b>${esc(t[0])}</b>${esc(t[1])}</div>`;
const packList = () => [...T.KL.map(k => [k[0], k[2].map((t, i) => [k[1] + i, t])]), ...(S.me.mine.length ? [['Yours', S.me.mine]] : [])];
const checks = l => l.map(x => `<label class="ck"><input type="checkbox" data-pk="${esc(x[0])}" ${S.me.pack[x[0]] ? 'checked' : ''}><span>${esc(x[1])}</span></label>`).join('');
function packing(openAt = 0) {
  sheet(`<h2>Packing list</h2><p class="s">Your ticks stay on this phone.</p>${packList().map((k, i) => `<details ${i === openAt ? 'open' : ''}><summary><span>${esc(k[0])}</span><span class="s ct">${ticked(k[1])}/${k[1].length}</span></summary>${checks(k[1])}</details>`).join('')}<form id="af" class="row"><input type="text" id="an" placeholder="Add your own" aria-label="Add your own item" maxlength="80"><button class="go">Add</button></form>`);
  $('af').onsubmit = e => { e.preventDefault(); const t = $('an').value.trim(); if (t) { setMe('mine', [...S.me.mine, ['u' + Date.now(), t]]); packing(packList().length - 1); } };
}
const before = () => sheet(`<h2>Before you go</h2><p class="s">Your ticks stay on this phone.</p>${checks(preList())}`);
function passport() {
  const SP = ['Not yet', 'Snack', 'Half a drink', 'Full drink'], v = T.C.map((_, i) => S.me.pass[i] || 0), seen = v.filter(Boolean).length, sips = v.reduce((a, x) => a + [0, 0, .5, 1][x], 0);
  sheet(`<h2>World Showcase passport</h2><p class="big2"><b>${seen} of ${T.C.length} countries, ${sips} ${sips === 1 ? 'drink' : 'drinks'}</b></p><p>${sips >= 3 ? 'Good place to switch to snacks and water.' : sips >= 1.5 ? 'Water break, then carry on.' : 'Split your favorites and snack at the rest.'} Tap a country to stamp it.</p><div class="who">${T.C.map((c, i) => `<button data-c="${i}" style="${S.me.pass[i] ? 'background:var(--go);color:var(--goink)' : ''}"><b>${esc(c)}</b>${SP[S.me.pass[i] || 0]}</button>`).join('')}</div>`, e => {
    const c = e.target.closest('[data-c]')?.dataset.c; if (c === undefined) return;
    const y = sheetEl.scrollTop; setMe('pass', { ...S.me.pass, [c]: ((S.me.pass[c] || 0) + 1) % 4 }); buzz(); passport(); sheetEl.scrollTop = y;
  });
}

// ---- Map ----
const meetPos = () => { const m = get('meet'); return m?.p ? [m.p.a, m.p.o] : null; };
function map() {
  mountMap(view, {
    parks: PK, names: T.P, park, filter: mapF, focus: mapView?.focus, pins: T.pins || [], next: nextFor(park), meet: get('meet') && { ...get('meet'), p: meetPos() },
    setPark: k => { park = k; mapView = null; render(); }, setFilter: f => { mapF = f; mapView = null; render(); }, openStop, toast, sheet
  });
  mapView = null;
}
const nextFor = k => { const d = T.D.findIndex((x, i) => i + 1 === day && x.i.some(s => parkOf(s) === k)) + 1; const i = d && stops(d).find(s => !over(s) && parkOf(s) === k && spot(s)); return i ? { id: i.id, n: i.n, p: spot(i), tm: i.tm } : null; };

// ---- shell ----
const TABS = { today: ['Today', 'today', today], map: ['Map', 'map', map], rides: ['Rides', 'rides', rides], family: ['Family', 'family', family], guide: ['Guide', 'guide', guide] };
const SUB = { passes, memories }; // pages inside Guide
function go(t) { if (t === tab) { view.scrollTo({ top: 0, behavior: 'smooth' }); return; } if (SUB[t]) history.pushState({ sub: 1 }, ''); tab = t; render(); view.scrollTop = 0; }
function render() {
  document.body.classList.toggle('sunny', !!S.me.sun);
  if (!T || sheetEl.open) return;
  document.body.classList.toggle('hb', tab === 'today'); $('bar').hidden = tab !== 'today';
  const a = document.activeElement; if (a && view.contains(a) && /INPUT|TEXTAREA/.test(a.tagName)) return; // never wipe what someone's typing
  const y = view.scrollTop; (SUB[tab] || TABS[tab][2])(); view.scrollTop = y;
  document.querySelectorAll('#tabs button').forEach(b => { const o = b.dataset.tab === (SUB[tab] ? 'guide' : tab); b.classList.toggle('on', o); if (o) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
}
addEventListener('resize', () => { if (tab === 'today' && $('trail')) { drawTrail($('trail')); fitCard(); } });
document.fonts?.ready.then(() => { if ($('trail')) { drawTrail($('trail')); fitCard(); } });
let q = 0; const soon = () => { if (!q) q = requestAnimationFrame(() => { q = 0; render(); }); };

view.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return; const d = b.dataset;
  if (d.sun) { setMe('sun', !S.me.sun); }
  else if (d.whole) $('whole').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth' });
  else if (d.more) { $('ds').classList.add('all'); b.hidden = true; }
  else if (d.owl) { buzz(); toast('You found today\'s owl!'); }
  else if (d.day) { day = +d.day; const p = parkOf(nextStop(day) || stops(day)[0]) || parkOf(stops(day).find(parkOf) || {}); if (p) park = p; render(); }
  else if (d.stop) openStop(d.stop);
  else if (d.do) mark(d.do, 'done'); else if (d.sk) mark(d.sk, 'skip');
  else if (d.catch) catchUp(d.catch);
  else if (d.who !== undefined) setMe('who', d.who);
  else if (d.send) sendTimes(); else if (d.paste) pasteTimes();
  else if (d.wx) openWeather(); else if (d.go) go(d.go);
  else if (d.open) ({ pack: () => packing(), pre: before, pass: passport }[d.open] || (() => go(d.open)))();
  else if (tab === 'rides' && d.park) { park = d.park; render(); }
  else if (d.ride) openRide(d.ride);
  else if (d.name) { S.me.name = d.name; status('All good'); }
  else if (d.rename) setMe('name', ''); else if (d.st) { status(d.st); buzz(); }
  else if (d.meet) setMeet(); else if (d.unmeet) put('meet', null);
  else if (d.meetmap) { const p = meetPos(), k = Object.keys(PK).sort((a, z) => metres(PK[a].c, p) - metres(PK[z].c, p))[0]; park = k; mapView = { focus: p }; go('map'); }
  else if (d.pic) openPic(d.pic);
});
document.addEventListener('change', e => {
  const t = e.target;
  if (t.dataset.time) { put('time:' + t.dataset.time, t.value || null); }
  if (t.dataset.pk) { setMe('pack', { ...S.me.pack, [t.dataset.pk]: t.checked }); const g = t.closest('details'), c = g?.querySelector('.ct'); if (c) c.textContent = `${g.querySelectorAll('input:checked').length}/${g.querySelectorAll('input').length}`; }
});
$('bar').onclick = e => { const b = e.target.closest('button'); if (b) help(b.dataset.h); };
$('tabs').onclick = e => { const b = e.target.closest('button'); if (b) go(b.dataset.tab); };

async function begin({ trip, room }) {
  T = trip; setClock(T.tz, T.start);
  PK = await fetch('data/parks.json').then(r => r.json()).catch(() => ({}));
  const n = now(); liveDay = n.day >= 1 && n.day <= T.D.length ? n.day : 0; day = liveDay || 2;
  if (n.day <= 1) day = liveDay || 1;
  park = parkOf(stops(day).find(parkOf) || {}) || 'ep';
  $('tabs').innerHTML = Object.entries(TABS).map(([k, v]) => `<button data-tab="${k}"><img src="art/i-${v[1]}.webp" alt=""><span>${v[0]}</span></button>`).join('');
  $('tabs').hidden = false; $('bar').innerHTML = helpBar(); view.classList.remove('full');
  pics = await photos.all().catch(() => []);
  render(); onChange(soon); onGeo(soon);
  if (S.me.loc) locate();
  weather().then(x => x && render());
  startSync(room, soon).catch(() => { sync.state = 'error'; soon(); });
  setInterval(() => { if (document.hidden) return; const d = now().day; if (d !== liveDay && d >= 1 && d <= T.D.length) { liveDay = day = d; } if (tab === 'today' || tab === 'rides') render(); weather().then(x => x && render()); }, 6e4);
}
function lock(msg = '') {
  const alone = navigator.standalone || matchMedia('(display-mode:standalone)').matches, ios = /iPhone|iPad/.test(navigator.userAgent);
  const night = matchMedia('(prefers-color-scheme:dark)').matches, pic = scene({ park: 'ep', night });
  view.className = 'full';
  view.innerHTML = `<form class="lock"><div class="lp" style="background:${BAND[night ? 'night' : 'day']}">${pic}</div><h1>Trail Days</h1>${alone ? '' : `<div class="hint"><b>Install it first</b><br>${ios ? 'In Safari, tap Share, then Add to Home Screen. Open it from there and enter the code.' : 'In Chrome, open the menu and tap Install app or Add to Home screen. <button type="button" id="inst" hidden>Install</button>'}</div>`}<p>Enter your family code. You only do this once.</p><input id="code" aria-label="Family code" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="XXXX-XXXX-XXXX-XXXX"><button class="go">Open</button><p role="alert" id="msg">${msg}</p></form>`;
  view.querySelector('form').onsubmit = async e => {
    e.preventDefault(); $('msg').textContent = 'Checking';
    try { const r = await unlock($('code').value); navigator.storage?.persist?.().catch(() => {}); await begin(r); }
    catch (x) { $('msg').textContent = x instanceof TypeError ? 'No connection. Try again with signal.' : 'That code doesn\'t match. Check each letter.'; }
  };
  if (prompt) offer();
}
let prompt = null;
const offer = () => { const b = $('inst'); if (b) { b.hidden = false; b.onclick = () => prompt.prompt(); } };
addEventListener('beforeinstallprompt', e => { e.preventDefault(); prompt = e; offer(); });

if ('serviceWorker' in navigator) {
  const had = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.register('sw.js').then(r => document.addEventListener('visibilitychange', () => { if (!document.hidden) r.update().catch(() => {}); })).catch(() => {});
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (had) toast('Updated', 'Reload', () => location.reload()); });
}
unlockSaved().then(r => r ? begin(r) : lock()).catch(() => lock('Couldn\'t load. Check your connection and reopen the app.'));
