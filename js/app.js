import { $, esc, S, get, put, setMe, onChange, unlock, unlockSaved, setClock, now, toMin, fmt, span, ago, geo, onGeo, locate, metres, walk } from './core.js';
import { L as LIVE, weather, waits, waitFor, sky } from './live.js';
import { scene, duck, soften, landmark, scenery, drawTrail, BAND, TICK } from './scene.js';
import { sync, startSync } from './sync.js';
import * as photos from './photos.js';
import { mountMap } from './map.js';
import * as R from './times.js';
import { readTimes } from './readtimes.js';
import * as BN from './booknext.js';
import * as A from './adjust.js';
import * as F from './food.js';

let T, T0 = '', PK = {}, tab = 'today', day = 1, liveDay = 0, park = 'ep', mapF = 'next', pics = [], urls = {}, mapView = null;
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
addEventListener('popstate', () => { if (sheetEl.open) sheetEl.close(); else if (SUB[tab]) go(SUB[tab][1]); });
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
const ridesOf = i => (i.bk || []).map(b => ({ id: b[0], n: b[1], r: R.ride(b[0]), quiet: b[2] })).filter(x => !x.quiet || x.r.st === 'booked'); // quiet ones only show once they're booked
const booked = i => ridesOf(i).filter(x => x.r.st === 'booked').map(x => `${x.n}${x.r.s ? ', ' + R.span2(x.r) : ''}`);
const whole = t => t.replace(/\d+:\d\d(?: [AP]M)?(?: to \d+:\d\d)? [AP]M$/, m => `<span class="nb">${m}</span>`); // keep a time range on one line
const lineSay = id => `regular line${T.line[id] && R.plan(id).st === 'line' ? ', ' + T.line[id] : ''}`;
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
// Every stop says what kind it is: Must-do or Optional, plus Pass or Reserved when there's one.
// Meals, travel and hotel stops aren't things you'd skip, so they never say Optional.
const tags = i => { const t = `${i.m ? '<span class="tag must">Must-do</span>' : T.M[i.id]?.length > 2 ? '<span class="tag opt">Optional</span>' : ''}${ridesOf(i).some(x => x.r.st === 'open') ? '<span class="tag pass">Pass</span>' : ''}${i.rs || booked(i).length ? '<span class="tag res">Reserved</span>' : ''}`; return t && `<span class="tags">${t}</span>`; };
const passLine = i => { const l = ridesOf(i); return l.length ? `<p class="passes">${l.map(x => `<span><b>${esc(x.n)}</b> ${x.r.st === 'booked' ? whole(`reserved${x.r.s ? ', ' + R.span2(x.r) : ''}`) : x.r.st === 'line' ? esc(lineSay(x.id)) : 'pass, book it that day'}</span>`).join('')}</p>` : ''; };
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

// Anything past the essentials folds away, and stays the way you left it.
const folds = new Set();
const fold = (k, t, h) => h ? `<details data-f="${k}"${folds.has(k) ? ' open' : ''}><summary>${t}</summary><div class="fo">${h}</div></details>` : '';
view.addEventListener('toggle', e => { const k = e.target.dataset?.f; if (k) folds[e.target.open ? 'add' : 'delete'](k); }, true);

// ---- Today ----
const CHEV = '<svg class="cv" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg>';
const SUN = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M5 19l2-2M17 7l2-2"/></svg>';
function today() {
  const d = T.D[day - 1], a = stops(day), n = nextStop(day), bn = BN.current(day), t = now(), wx = LIVE.wx?.days[dateOf(day)], k = a.filter(over).length;
  const until = 1 - t.day, late1 = behind(), soon = bn?.later ? `<button class="soon" data-soon="${bn.from}">Still to book: ${esc(passName(bn.id))}</button>` : '';
  const nowWx = t.day === day && LIVE.wx && Date.now() - LIVE.wx.at < 72e5;
  const night = matchMedia('(prefers-color-scheme:dark)').matches || (t.day === day && (t.min >= 1080 || t.min < 360));
  const here = parkOf(n || a.at(-1)) || parkOf(a.find(parkOf) || {}) || (a.at(-1).ic === 'plane' ? 'fly' : 'hotel');
  const pic = scene({ night, park: here });
  view.innerHTML = `<header id="hero" class="${night ? 'night' : ''}" style="--band:${BAND[night ? 'night' : 'day']}"><div class="band">
<div id="days" role="group" aria-label="Days">${T.D.map((q, i) => `<button data-day="${i + 1}" class="${i + 1 === day ? 'on' : ''}" aria-pressed="${i + 1 === day}" aria-label="${q.w}, ${T.NM[i]}"><small>${q.w.slice(0, 3)}</small>${+dateOf(i + 1).slice(-2)}</button>`).join('')}</div>
<div class="hd${T.NM[day - 1].length > 13 ? ' long' : ''}"><h1><button data-about="1">${esc(T.NM[day - 1])}${CHEV}</button></h1>${wx ? `<button class="wx" data-wx="1" aria-label="Weather">${nowWx ? `<b>${LIVE.wx.now[0]}°</b>` : `<b>${wx.hi}°</b>`}<span>${wx.rain >= 30 ? `${wx.rain}% rain` : sky(wx.code)}</span></button>` : '<i></i>'}
<p>${k ? `${k} of ${a.length} finished` : esc(d.t)}${until > 0 ? `, ${until} ${until === 1 ? 'day' : 'days'} to go` : ''}</p></div></div><div id="post">${pic}<button data-wx="1" aria-label="Weather"></button></div></header>
<div class="page">${bn && !bn.later ? bookCard(bn) : n ? `<section id="card"><button class="x" data-stop="${n.id}"><span><p class="tm">${esc(when(n))}</p><h2>${esc(n.n)}</h2>${booked(n).length ? passLine(n) : ''}</span>${CHEV}</button>
<div class="row one">${BN.door(n) ? `<button class="go in" data-in="${BN.door(n)}">We're in, book next</button>` : `<button class="go" data-do="${n.id}">Done</button>`}</div>
${late1 ? `<button class="soon" data-catch="${late1.id}">Running late? Skip ahead</button>` : ''}${soon}</section>`
    : `<section id="card"><h2>That's the day</h2><div class="row"><button class="line" data-about="1">${day < T.D.length ? 'See tomorrow' : 'About today'}</button></div>${soon}</section>`}</div>${trailMap(a, n)}`;
  drawTrail($('trail')); fitCard();
}
// One ride to book, right after scanning in. Everyone's phone shows the same one.
const passName = id => T.B.find(b => b[1] === id)[2];
const bookCard = x => `<section id="card" class="bk"><p class="tm">Book this next</p><h2>${esc(passName(x.id))}</h2><p class="aim">Aim for <b>${esc(x.aim)}</b></p>
<div class="row"><button class="go" data-got="${x.id}">Got it</button><button class="line" data-none="${x.id}" data-from="${x.from}">None left</button></div>
<div class="row even two3"><button data-rode="${x.id}">Already rode it</button><button data-later="${x.from}">Later</button></div></section>`;
// Each answer can be taken back, unless someone else has answered since.
function answer(say, back) {
  buzz(); const x = BN.current(day); toast(x && !x.later ? say : say === 'Saved for later' ? say : `${say}. Nothing else to book now`, 'Undo', () => { if (!back()) toast('Someone changed it since.'); });
}
function scanIn(id) {
  const d = T.B.find(b => b[1] === id)[4], back = BN.scan(id, d); if (d !== day) day = d;
  if (tab !== 'today') go('today'); view.scrollTop = 0; answer(`In: ${passName(id)}`, back);
}
// A pass worth checking for until the day it's for, or until someone adds its time.
const keepLook = d => T.keep && d <= T.keep.day && now().day <= T.keep.day && R.ride(T.keep.id).st !== 'booked' ? `<button class="wide" data-keep="${T.keep.id}">${esc(T.keep.t)}</button>` : '';
// Tap the day's name for what it's about, directions and tomorrow.
const about = () => { const d = T.D[day - 1]; sheet(`<h2>${esc(T.NM[day - 1])}</h2><p class="s">${esc(d.w)}, ${esc(d.t)}</p>${d.intro ? `<p>${esc(d.intro)}</p>` : ''}${dirs(day)}${tomorrow(d)}`); };
// How each day ends: when to leave tomorrow.
const tomorrow = d => { const t = d.n.replace(/^(Tomorrow:|The end\.)\s*/, ''); return `<section class="panel tmr"><h2>${/^Tomorrow/.test(d.n) ? 'Tomorrow' : 'The end'}</h2><p>${esc(t[0].toUpperCase() + t.slice(1))}</p></section>`; };
const dirs = d => { const g = T.go?.[d] || [], to = q => /Android/.test(navigator.userAgent) ? 'https://www.google.com/maps/dir/?api=1&destination=' + encodeURIComponent(q) : 'https://maps.apple.com/?daddr=' + encodeURIComponent(q); return g.length ? `<div class="dirs">${g.map(x => `<a href="${esc(to(x[1]))}" target="_blank" rel="noopener">Directions to ${esc(x[0])}</a>`).join('')}</div>` : ''; };
// The picture gives up some sky on small phones, so every button on the card shows.
function fitCard() {
  const pic = $('pic'); if (!pic) return;
  pic.style.height = ''; const last = [...view.querySelectorAll('#card .row, #card .soon')].at(-1); if (!last || S.me.sun) return;
  const full = pic.offsetWidth * 230 / 390, over = last.getBoundingClientRect().bottom + view.scrollTop + 10 - view.getBoundingClientRect().bottom;
  if (over > 0) pic.style.height = (full - over < 46 ? 0 : full - over) + 'px';
  pic.classList.toggle('cut', over > 4); pic.querySelector('.in').style.bottom = over > 0 ? -Math.min(over, full * .3) + 'px' : '';
}
// The day as one long painted path. Each stop is a landmark, with its words on a plain label.
function trailMap(a, n) {
  const magic = /wizard/i.test(T.D[day - 1].t), evening = i => { const m = toMin(i.tm); return m !== null ? m >= 1065 : /dark|dinner|evening|night|until/i.test(i.tm); }, from = a.findIndex(evening);
  const owlAt = a.length > 4 ? (day * 5 + 1) % (a.length - 2) + 1 : a.length - 1;
  return `<section id="trail" aria-label="Trail map of the day"><div class="sky${from < 0 ? ' dayonly' : ''}" aria-hidden="true"><i></i><i></i></div><svg id="road" aria-hidden="true"></svg>${a.map((i, q) => {
    const right = q % 2 === 1, late = from >= 0 && q >= from, l = landmark(i, q, late), b = booked(i), done = over(i), nx = i === n;
    return `<div class="st ${right ? 'r' : 'l'}${done ? ' over' : ''}${nx ? ' nx' : ''}${late ? ' late' : ''}">${scenery(q, right, owlAt, late, magic || /wizarding|^paris/i.test(i.n))}<button class="stop" data-stop="${i.id}"><span class="lm">${l ? `<span class="tile"><img src="art/d-${l}.webp" alt=""></span>` : art(i.ic, 'flat')}</span><span class="lab">${nx ? '<span class="nw">Next stop</span>' : ''}<span class="tm">${esc(i.tm)}</span><b>${esc(i.n)}</b>${done ? '' : b.length ? b.map(x => `<span class="mn bkd">${whole(esc(x))}</span>`).join('') : i.rs ? '<span class="mn bkd">Reserved</span>' : ''}${done ? `<span class="fin">${has('done:' + i.id) ? TICK + 'Finished' : 'Skipped'}</span>` : ''}</span></button>${nx ? `<span class="flock" aria-hidden="true">${[3, 2, 1, 0].map(k => duck(k, 34)).join('')}</span>` : has('done:' + i.id) ? `<i class="chk">${TICK}</i>` : ''}</div>`;
  }).join('')}${from < 0 ? '<div style="height:90px"></div>' : ''}<div class="finale" ${from < 0 ? 'hidden' : ''} aria-hidden="true"><img src="art/t-fw1.webp" alt=""><img src="art/t-fw2.webp" alt=""><img src="art/t-fw3.webp" alt=""></div></section>`;
}
const ICON = {
  late: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 3"/></svg>',
  b: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21v-7M12 14Q12 9 5 8M12 14q0-5 7-6M8 5L5 8l3 3M16 5l3 3-3 3"/></svg>',
  out: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12l8-7 8 7M6 11v9h12v-9M10 20v-5h4v5"/></svg>',
  wc: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3q6 7 6 11a6 6 0 01-12 0q0-4 6-11zM9 14q0 3 3 3"/></svg>',
  food: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 3v18M4 3v5q0 3 3 3t3-3V3M17 21V3q-4 3-4 10h4"/></svg>',
  sit: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9h16M4 13h16M6 13v7M18 13v7M6 9V5M18 9V5"/></svg>'
};
// The four things you need when you're tired. Always on screen on Today, and inside every stop.
const HELP = [['Bathroom', 'Bathroom', ICON.wc], ['Eat', 'Food', ICON.food], ['Sit', 'Rest', ICON.sit], ['help', 'Help', ICON.b]];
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
  if (k === 'help') return helpMenu(i, dn, back1, id);
  if (k === 'Eat' && T.food) return food(dn, i, back1, id);
  const l = near(k, i).slice(0, 3), mk = parkOf(i), W = { Bathroom: ['Best bathroom', 'wc', 'bathrooms'], Sit: ['Where to rest', 'sit', 'places to rest'] }[k];
  const own = l[0]?.s === i, none = { Bathroom: 'Nothing saved for today. Any hotel or airport bathroom will do.', Sit: 'Sit right where you are. Nothing today can\'t wait.' }[k];
  sheet(`${back1}<h2>${W[0]}</h2><p class="s">For ${esc(i.n)}</p>${l.length ? `<div class="box best">${own ? '' : `<b>Closest, at ${esc(l[0].s.n)}</b>`}<p>${esc(l[0].t)}</p></div>` : `<p>${none}</p>`}
${mk ? `<div class="row"><button class="go" data-map="${W[1]}">See all ${W[2]} on the map</button></div>` : ''}${l.length > 1 ? `<h3>Also today</h3><dl>${l.slice(1).map(x => `<dt>${esc(x.s.n)}</dt><dd>${esc(x.t)}</dd>`).join('')}</dl>` : ''}`, e => {
    const b = e.target.closest('button')?.dataset; if (!b) return;
    if (b.b) openStop(id);
    if (b.map) { park = mk; mapF = b.map; shut(() => go('map')); }
  });
}
// Food: this stop first, then the day's best, then every area. Opened from the Guide it has a day picker instead.
function food(d, i, back1 = '', id = null) {
  let kind = ''; const l = i ? near('Eat', i)[0] : null, mk = i && parkOf(i), at = i ? F.areaAt(d, stops(d), i.id) : null;
  const chips = () => `<div class="fk" role="group" aria-label="Show">${['', ...F.KINDS].map(k => `<button data-k="${k}" class="${k === kind ? 'on' : ''}" aria-pressed="${k === kind}">${k || 'All'}</button>`).join('')}</div>`;
  const dayRow = () => i ? '' : `<div class="fd" role="group" aria-label="Day">${T.D.map((q, n) => `<button data-fd="${n + 1}" class="${n + 1 === d ? 'on' : ''}" aria-pressed="${n + 1 === d}" aria-label="${q.w}">${q.w.slice(0, 3)}</button>`).join('')}</div>`;
  const inside = () => `${T.foodNote?.[d] ? `<p class="s fnote">${esc(T.foodNote[d])}</p>` : ''}${chips()}<div id="fl">${F.list(d, kind, at)}</div>`;
  sheet(`${back1}<h2>Food</h2>${i ? `<div class="box best"><b>${l?.s === i ? `At ${esc(i.n)}` : l ? `Closest, at ${esc(l.s.n)}` : 'Right now'}</b><p>${esc(l ? l.t : 'Nothing saved for this stop.')}</p></div>` : ''}<div id="fb">${dayRow()}${inside()}</div>${mk ? `<div class="row"><button class="line" data-map="1">See all food on the map</button></div>` : ''}`, e => {
    const b = e.target.closest('button')?.dataset; if (!b) return;
    if (b.b) openStop(id);
    if (b.k !== undefined || b.fd) { if (b.fd) d = +b.fd; else kind = b.k; $('fb').innerHTML = dayRow() + inside(); $('fb').querySelector(b.fd ? `[data-fd="${d}"]` : `[data-k="${kind}"]`).focus({ preventScroll: true }); }
    if (b.map) { park = mk; mapF = 'food'; shut(() => go('map')); }
  });
}
const backTo = id => id ? openStop(id) : help('help');
const toHelp = '<button class="back" data-b="1"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>Help</button>';
function helpMenu(i, dn, back1, id) {
  const late = !id && dn === day && behind();
  sheet(`${back1}<h2>Help</h2><div class="menu">${late ? `<button data-m="late">${ICON.late}<span><b>Catch up</b>Skip to ${esc(late.n)}</span></button>` : ''}<button data-m="alt">${ICON.b}<span><b>Plan B</b>Running late, or it isn't working</span></button><button data-m="bail">${ICON.out}<span><b>Bail out</b>Head back to the hotel</span></button><button data-m="sun">${SUN}<span><b>${S.me.sun ? 'Show the art again' : 'Bright sun mode'}</b>${S.me.sun ? 'Back to the pictures' : 'Bigger, black on white'}</span></button></div>${T.help?.days.includes(dn) ? fold('help', esc(T.help.title), `<p>${esc(T.help.text)}</p>`) : ''}`, e => {
    const b = e.target.closest('button')?.dataset; if (!b) return;
    if (b.b) openStop(id);
    if (b.m === 'late') { catchUp(late.id); shut(); }
    if (b.m === 'alt') planB(i, dn, back1 || toHelp, id);
    if (b.m === 'bail') bail(dn, back1 || toHelp, id);
    if (b.m === 'sun') { setMe('sun', !S.me.sun); shut(); }
  });
}
function planB(i, dn, back1, id) {
  const a = stops(dn), live = i === nowStop() && dn === day, late1 = live && behind(), after1 = a.slice(a.indexOf(i) + 1).find(s => !over(s));
  const held = s => s.rs || booked(s).length, left = a.slice(a.indexOf(i)).filter(s => !over(s) && (s.m || held(s))), keep = left.filter((s, q) => held(s) || q < 4), jump = late1 && nextStop(day) !== late1 ? late1 : null;
  const tips = T.SX.flatMap(g => g[1]).filter(t => /^(Split up on purpose|Pick a meeting spot)$/.test(t[0]));
  sheet(`${back1}<h2>Plan B</h2><p class="a">${esc(i.n)}</p><div class="box pb">${esc(i.alt || 'No backup needed. If you\'re done, skip it and go rest.')}</div>
${jump ? `<div class="row"><button class="go" data-j="${jump.id}">Skip to ${esc(jump.n)}</button></div>` : after1 && !over(i) ? `<div class="row"><button class="line" data-sk="${i.id}">Skip this. Next is ${esc(after1.n)}</button></div>` : ''}
${fold('late', 'What to keep if you\'re late', `${keep.length ? `<p>Skip what you like, but keep ${keep.length > 1 ? 'these' : 'this'}:</p><ul>${keep.map(s => `<li><b>${esc(s.tm)}</b> ${esc(s.n)}${booked(s).map(x => `. ${esc(x)}`).join('')}</li>`).join('')}</ul>` : '<p>Nothing left today has to happen. Go slowly.</p>'}`)}
${parkOf(i) ? fold('split', 'Splitting up', `<p>Passes belong to each person, so everyone's still work.</p>${tips.map(tip).join('')}<div class="row"><button class="go" data-spot="1">Set a meeting spot</button></div>`) : ''}`, e => {
    const b = e.target.closest('button')?.dataset; if (!b) return;
    if (b.b) backTo(id);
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
  const i = stopById(id), x = i.x || {}, m = T.M[id], p = spot(i), fx = fill(i), dist = far(p);
  const dl = ks => { const l = ks.filter(k => x[k] || fx[k]); return l.length ? `<dl>${l.map(k => x[k] ? `<dt>${esc(T.LB[k] || k)}</dt><dd>${esc(x[k])}</dd>` : `<dt>${esc(fx[k][0])}</dt><dd>${esc(fx[k][1])}</dd>`).join('')}</dl>` : ''; };
  const team = Object.keys(x).filter(k => k.startsWith('Team')), main = m?.[1] ? `<p><b>Main thing:</b> ${esc(m[1])}</p>` : '';
  sheet(`<p class="tm">${esc(i.tm)}</p><h2>${esc(i.n)}</h2><p>${esc(i.b)}</p>${passLine(i)}${i.pf ? '<p class="s">Bathroom first.</p>' : ''}
${!over(i) && BN.door(i) ? `<button class="wide up" data-in="${BN.door(i)}">We're in, book next</button>` : ''}<div class="row">${over(i) ? `<button class="line" data-un="${id}">Put it back</button>` : `<button class="${BN.door(i) ? 'line' : 'go'}" data-do="${id}">Done</button><button class="line" data-sk="${id}">Skip</button>`}</div>
<div class="folds">${fold('ride', x.Ride || team.length ? 'The plan here' : 'About this stop', `${m || i.m ? `<p class="s">${[m && esc(m[0]), dist !== null && dist !== undefined && walk(dist)].filter(Boolean).join(' · ')}</p>${tags(i)}` : ''}${main}${dl([...team, 'Ride'])}${ridesOf(i).filter(x => R.changed(x.id)).map(x => `<p class="s">${esc(x.n)} changed since this plan was made, so some advice here may not fit.</p>`).join('')}`)}
${i.alt ? fold('alt', 'Plan B', `<p>${esc(i.alt)}</p>`) : ''}
${fold('tips', 'Secrets and tips', dl(['Look for', 'Secret', 'Tip']))}
${fold('care', 'Food, bathroom and rest', dl(['Eat', 'Bathroom', 'Sit']))}</div>
<div class="row even">${p ? `<button data-show="${id}">Show on map</button>` : ''}<button data-snap="${id}">Add a photo</button></div>${helpBar(id)}`, e => {
    const b = e.target.closest('button')?.dataset; if (!b) return;
    if (b.do || b.sk || b.un) { if (b.un) undo(id); else mark(id, b.do ? 'done' : 'skip'); shut(); }
    if (b.in) shut(() => scanIn(b.in));
    if (b.show) { park = parkOf(i); mapF = 'next'; shut(() => { mapView = { focus: p }; go('map'); }); }
    if (b.h) help(b.h, id);
    if (b.snap) shut(() => { go('memories'); addPhoto(id); });
  });
}
function openWeather() {
  const w = LIVE.wx?.days[dateOf(day)], c = now();
  if (!w) return sheet(`<h2>Weather</h2><p>${navigator.onLine === false ? 'No signal, and no forecast saved for this day yet.' : 'The forecast for this day isn\'t here yet. Try again in a bit.'}</p>`);
  sheet(`<h2>${esc(T.D[day - 1].w)}</h2><p class="s">Forecast for the parks, updated ${ago(LIVE.wx.at)}${day - c.day > 6 ? '. This far out, it will change' : ''}.</p>${w.h.filter(h => h[0] >= 7 && h[0] <= 22).map(h => `<div class="it two"><span><b>${h[0] % 12 || 12} ${h[0] < 12 ? 'AM' : 'PM'}</b><span class="s">${sky(h[3])}${h[2] >= 20 ? `, ${h[2]}% rain` : ''}</span></span><span class="n big">${h[1]}°</span></div>`).join('')}`);
}
function bail(dn = day, back1 = '', id = null) {
  const b = T.BO[dn];
  if (!b) return sheet(`${back1}<h2>Bail out</h2><p>No park today. Go lie down.</p>`, e => { if (e.target.closest('[data-b]')) backTo(id); });
  sheet(`${back1}<h2>Bail out</h2><p>No reasons needed. Your ticket gets you back in the same day.</p><div class="row" style="grid-template-columns:1fr"><button class="go" data-tell="1">Tell the family I'm heading out</button></div><dl><dt>Right now</dt><dd>Tell the family. Go to the bathroom. Order the car while you walk.</dd><dt>Where to get picked up</dt><dd>${esc(b.p)}</dd><dt>Best time to go</dt><dd>${esc(b.w)}</dd><dt>If you're coming back</dt><dd>${esc(b.b)}</dd><dt>If you feel faint or unwell</dt><dd>Sit down and tell the nearest employee before you try to leave. First Aid can come to you. Nobody unwell rides back alone.</dd><dt>Everyone else</dt><dd>Keep going. Passes belong to each person, so theirs still work.</dd></dl>`, async e => {
    if (e.target.closest('[data-b]')) return backTo(id);
    if (!e.target.closest('[data-tell]')) return;
    if (S.me.name) status('Heading out');
    if (sync.state === 'on' && S.me.name) { toast('They\'ll see it under More, Family.'); shut(); return; }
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
  view.innerHTML = `<div class="pad">${backTab('map', 'Map')}<h1>Rides</h1><div class="chips">${Object.entries(T.P).map(([k, v]) => `<button data-park="${k}" class="${k === park ? 'on' : ''}" aria-pressed="${k === park}">${esc(v)}</button>`).join('')}</div>
${age}${LEVEL.map((h, lv) => { const li = list.filter(x => x.r[2] === lv + 1); return li.length ? `<h2 class="sech">${h}</h2><div class="list${old ? ' faded' : ''}">${li.map(({ r, w: q }) => `<button class="it two${S.me.rode[r[0]] ? ' done' : ''}" data-ride="${r[0]}"><span><b>${S.me.fav[r[0]] ? '★ ' : ''}${esc(r[3])}</b><span class="s">${esc(r[4])}</span></span><span class="n a">${say(q)}</span></button>`).join('')}</div>` : ''; }).join('')}</div>`;
  const on = view.querySelector('.chips .on'); on.parentNode.scrollLeft = on.offsetLeft - (on.parentNode.clientWidth - on.offsetWidth) / 2;
  waits(park, pi?.wiki).then(x => x && tab === 'rides' && render());
}

// ---- Passes ----
const backTab = (k, n) => `<button class="back" data-go="${k}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>${n}</button>`, back = backTab('more', 'More');
const rideRow = (b, note) => { const r = R.ride(b[1]); return `<button class="it two rt" data-edit="${b[1]}"><span><b>${esc(b[2])}</b>${r.s ? `<span class="rw">${R.span2(r)}</span>` : ''}${note ? `<span class="s">${esc(note)}</span>` : ''}</span><span class="tag ${{ booked: 'res', open: 'opt', line: 'pass' }[r.st]}">${R.LABEL[r.st]}</span></button>`; };
const noteOf = b => R.changed(b[1]) ? '' : `${b[3]}${b[5] ? ` Book it ${T.book[b[1]][1]}.` : ''}`;
function passes() {
  const paid = T.prices.filter(p => p[2]), sum = paid.reduce((a, p) => a + p[1] * p[2], 0), note = b => whoDid(b[1]);
  const order = l => [...l].sort((a, b) => R.ride(a[1]).s?.localeCompare(R.ride(b[1]).s || '') || 0), is = b => R.ride(b[1]).st === 'booked';
  view.innerHTML = `<div class="pad"><h1>Passes</h1><button class="wide up" data-paste="1">Update times</button>${lastPaste()}${keepLook(T.keep?.day)}
${[...new Set(T.B.map(b => b[4]))].map(d => { const l = T.B.filter(b => b[4] === d), no = l.filter(b => !is(b)); return `<h2 class="sech">${esc(T.D[d - 1].w)}</h2>${A.misfits(d).length ? `<button class="wide fitp" data-fit="${d}">Fit the new pass time into the day</button>` : ''}<div class="list">${order(l.filter(is)).map(b => rideRow(b, note(b))).join('')}${no.length ? fold('open' + d, `Not booked (${no.length})`, no.map(b => rideRow(b, note(b) || b[3])).join('')) : ''}</div>`; }).join('')}
<section class="panel folds">${fold('share', 'Text our times to someone', `<div class="row"><button class="line" data-send="1">Send our times</button></div>`)}
${fold('price', 'What we paid', `${T.prices.map(p => `<div class="tip"><b>${esc(p[0])}, $${p[1]} each</b>${esc(p[3])}</div>`).join('')}<p>Bought so far: about $${sum} before tax.</p>`)}
${fold('uni', 'Universal', T.notes.map(x => `<div class="tip"><b>${esc(x[0])}</b>${esc(x[1])}</div>`).join(''))}</section></div>`;
}
// ---- Edit times ----
const whoDid = id => { const c = R.last(id); return !c ? '' : c.v.un ? `${c.by || 'Someone'} undid the last change ${ago(c.at)}.` : `${c.by || 'Someone'} changed this ${ago(c.at)}. It was ${R.say(c.v.was)}.`; };
// Changing the plan needs a name, so everyone can see who did it.
function named(f) {
  if (S.me.name) return f();
  sheet(`<h2>Who's this?</h2><p>So the others can see who changed it.</p><div class="who">${T.people.map(p => `<button data-name="${esc(p)}">${duck(T.people.indexOf(p), 58)}<b>${esc(p)}</b></button>`).join('')}</div>`, e => { const n = e.target.closest('[data-name]')?.dataset.name; if (n) { S.me.name = n; status('All good'); f(); } });
}
const undoRide = (id, at) => { if (at && R.last(id)?.at !== at) return toast('Someone changed it again since.'); if (R.undo(id)) { buzz(); askDay([dayOfRide(id)], () => toast(`${T.B.find(b => b[1] === id)[2]}: ${R.say(R.ride(id))}`)); } };
const editRide = (id, aim = '') => named(() => {
  const b = T.B.find(x => x[1] === id), c = R.last(id), r = R.ride(id), seen = JSON.stringify(r); let st = aim ? 'booked' : r.st, auto = !r.e, kept = [r.s || '', r.e || ''];
  sheet(`<p class="tm">${esc(T.D[b[4] - 1].w)}</p><h2>${esc(b[2])}</h2>${aim ? `<p>What time did you get? We're aiming for <b>${esc(aim)}</b>.</p>` : ''}${noteOf(b) && !c && !aim ? `<p>${esc(noteOf(b))}</p>` : ''}${c ? `<div class="box chg"><p>${esc(whoDid(id))}</p>${c.v.un || !c.v.was ? '' : '<button data-u="1">Undo</button>'}</div>` : ''}
${aim ? '' : `<div class="seg" role="group" aria-label="Status">${Object.entries(R.LABEL).map(([k, v]) => `<button data-s="${k}">${v}</button>`).join('')}</div>`}
<div class="two2"><label><b>Start</b><input type="time" id="rs" value="${kept[0]}"></label><label><b>End</b><input type="time" id="re" value="${kept[1]}"></label></div>
<p id="rerr" role="alert"></p><div class="row" id="rgo"><button class="go" data-ok="1">Save</button></div>`, e => {
    const d = e.target.closest('button')?.dataset; if (!d) return;
    if (d.u) shut(() => undoRide(id, c.at));
    if (d.s) { if (st === 'booked') kept = [$('rs').value, $('re').value]; st = d.s; [$('rs').value, $('re').value] = st === 'booked' ? kept : ['', '']; show(); }
    if (d.no) show();
    if (d.ok || d.any) {
      const s = $('rs').value, z = $('re').value; $('rerr').className = '';
      if (st === 'booked' && (!s || !z)) { $('rerr').textContent = 'Add a start and an end time.'; return; }
      if (st === 'booked' && z <= s) { $('rerr').textContent = 'The end has to be after the start. Check AM and PM.'; return; }
      if (JSON.stringify(R.ride(id)) !== seen && !d.any) { toast('Someone just changed this ride. Here\'s the new time.'); return editRide(id, aim); }
      const hits = st === 'booked' && !d.any ? (aim ? BN.near(id, s, z) : R.clashes(id, s, z)) : [];
      if (hits.length) { $('rerr').className = 'box'; $('rerr').innerHTML = `<b>${aim ? hits.map(esc).join('<br>') : `This overlaps ${hits.map(h => `${esc(h.n)}, ${R.span2(h.r)}`).join(', and ')}.`}</b><br>The day's order won't change.`; $('rgo').className = 'row even'; $('rgo').innerHTML = '<button class="go" data-any="1">Save anyway</button><button data-no="1">Go back</button>'; $('rgo').scrollIntoView({ block: 'end' }); return; }
      const n = { st, s: st === 'booked' ? s : null, e: st === 'booked' ? z : null };
      if (JSON.stringify({ s: n.s, e: n.e, st }) === JSON.stringify({ s: r.s, e: r.e, st: r.st })) return shut();
      const at = R.save(id, n); buzz(); shut(() => askDay([b[4]], () => toast(`${b[2]}: ${R.say(R.ride(id))}`, 'Undo', () => undoRide(id, at)), () => R.last(id)?.at === at && R.undo(id)));
    }
  });
  const show = () => { document.querySelectorAll('#body [data-s]').forEach(x => { x.classList.toggle('on', x.dataset.s === st); x.setAttribute('aria-pressed', x.dataset.s === st); }); $('rerr').className = ''; $('rerr').textContent = ''; $('rgo').className = 'row one'; $('rgo').innerHTML = '<button class="go" data-ok="1">Save</button>'; };
  $('rs').oninput = () => { if ($('rs').value) { st = 'booked'; if (auto || !$('re').value) { $('re').value = R.hour($('rs').value); auto = true; } } show(); };
  $('re').oninput = () => { auto = false; if ($('re').value) st = 'booked'; show(); };
  show();
});
// Booked times can travel by text message too, for when family sharing is off.
async function sendTimes() {
  const l = T.B.map(b => [b, R.ride(b[1])]).filter(x => x[1].st === 'booked' && x[1].s); if (!l.length) return toast('Nothing is booked yet.');
  const text = 'Our pass times\n' + l.map(([b, r]) => `${dayName(b)} | ${b[2]} | ${dash(r)}`).join('\n') + '\n\nTo add them: copy this message, then in the app go to Passes, Update times.';
  try { if (navigator.share) await navigator.share({ text }); else { await navigator.clipboard.writeText(text); toast('Copied. Paste it in your group chat.'); } } catch { /* closed the share screen */ }
}
const dayName = b => new Date(dateOf(b[4]) + 'T12:00:00Z').toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
const dash = r => { const a = fmt(r.s), e = fmt(r.e || R.hour(r.s)); return `${a.slice(-2) === e.slice(-2) ? a.slice(0, -3) : a}-${e}`; };
const pasteTimes = (kept = '') => named(() => {
  sheet(`<h2>Update times</h2><p>Paste the message with your new times. You'll check them before anything changes.</p><textarea id="pt" rows="6" aria-label="Paste the message">${esc(kept)}</textarea><p id="rerr" role="alert"></p><div class="row"><button class="go" data-read="1">Check them</button></div>
<div class="ask"><p>Need the times first? Send this to whoever checks the Disney app.</p><button class="line" data-ask="1">Copy request</button></div>`, async e => {
    const d = e.target.closest('button')?.dataset; if (!d) return;
    if (d.ask) { try { await navigator.clipboard.writeText(T.ask); toast('Copied. Now paste it in a message.'); } catch { sheet(`<h2>Copy this</h2><textarea rows="6" readonly>${esc(T.ask)}</textarea>`); $('body').querySelector('textarea').select(); } return; }
    if (d.read) {
      const text = $('pt').value, got = readTimes(text, T.B.map(b => ({ id: b[1], name: b[2], date: dateOf(b[4]) })));
      if (!text.trim()) { $('rerr').textContent = 'Paste the message first.'; return; }
      if (!got.good.length && !got.bad.length) { $('rerr').textContent = 'No times in that message.'; return; }
      checkTimes(got, text);
    }
  });
});
// Old and new, side by side, before anything is saved.
function checkTimes(got, text) {
  const next = Object.fromEntries(got.good.map(g => [g.id, { st: 'booked', s: g.s, e: g.e }])), seen = {}, ride = id => T.B.find(b => b[1] === id);
  const all = got.good.sort((a, b) => ride(a.id)[4] - ride(b.id)[4] || a.s.localeCompare(b.s)), eq = g => { const r = R.ride(g.id); return r.st === 'booked' && r.s === g.s && r.e === g.e; };
  const list = all.filter(g => !eq(g)), same = all.length - list.length; let warn = 0; for (const g of list) seen[g.id] = JSON.stringify(R.ride(g.id));
  const row = g => { const b = ride(g.id), hit = R.clashes(g.id, g.s, g.e, next); if (hit.length) warn++; return `<div class="chk2"><p class="s">${esc(T.D[b[4] - 1].w)}</p><h3>${esc(b[2])}</h3><p><span class="s">Now</span> ${esc(R.say(R.ride(g.id)))}</p><p class="new"><span class="s">New</span> <b>${R.span2(next[g.id])}</b></p>${hit.length ? `<p class="box pb"><b>Overlaps</b> ${hit.map(h => `${esc(h.n)}, ${R.span2(h.r)}`).join(', and ')}.</p>` : ''}</div>`; };
  const rows = list.map(row).join(''), n = list.length, t = n === 1 ? 'time' : 'times';
  sheet(`<h2>${n ? 'Check these first' : got.bad.length ? 'Nothing to change yet' : 'Already up to date'}</h2>${rows}${same ? `<p class="s same">${same} already ${same === 1 ? 'matches' : 'match'}.</p>` : ''}
${got.bad.length ? `<h3 class="cant">Couldn't read ${got.bad.length === 1 ? 'this one' : `these ${got.bad.length}`}</h3>${got.bad.map(b => `<div class="cr"><p>${esc(b.line.length > 140 ? b.line.slice(0, 140) + '...' : b.line)}</p><p><b>${esc(b.why)}</b></p>${b.id ? `<button data-hand="${b.id}">Set ${esc(ride(b.id)[2])} by hand</button>` : ''}</div>`).join('')}` : ''}
<div class="row${n ? ' even' : ''} stick">${n ? `<button class="go" data-ok="1">${warn ? 'Save anyway' : `Save ${n} ${t}`}</button>` : ''}<button class="line" data-no="1">${n ? 'Go back' : 'Back to the message'}</button></div>`, e => {
    const d = e.target.closest('button')?.dataset; if (!d) return;
    if (d.no) pasteTimes(text);
    if (d.hand) editRide(d.hand);
    if (d.ok) {
      if (list.some(g => JSON.stringify(R.ride(g.id)) !== seen[g.id])) { toast('Someone just changed a time. Check again.'); return checkTimes(got, text); }
      const r = {}; for (const g of list) r[g.id] = R.save(g.id, next[g.id]);
      put('paste', { r }); const at = S.sh.paste.at; buzz(); shut(() => askDay([...new Set(list.map(g => ride(g.id)[4]))], () => toast(`${n} ${t} saved`, 'Undo', () => undoPaste(at)), () => undoPaste(at, true)));
    }
  });
}
// One Undo for the whole message. A time someone changed since then is left alone.
const undoPaste = (at, quiet) => {
  const p = S.sh.paste; if (!p?.v?.r || p.at !== at) return toast('There\'s a newer update now.');
  const l = Object.entries(p.v.r), ok = l.filter(([id, a]) => R.last(id)?.at === a && R.undo(id)).length; put('paste', null); buzz();
  if (!quiet) askDay([...new Set(l.map(([id]) => dayOfRide(id)))], () => toast(ok === l.length ? `Put back ${ok} ${ok === 1 ? 'time' : 'times'}` : `Put back ${ok}. ${l.length - ok} changed since, so ${l.length - ok === 1 ? 'it stays' : 'they stay'}.`));
};
const lastPaste = () => { const p = S.sh.paste; if (!p?.v?.r || Date.now() - p.at > 864e5) return ''; const n = Object.keys(p.v.r).length; return `<div class="box chg"><p>${esc(p.by || 'Someone')} updated ${n} ${n === 1 ? 'ride' : 'rides'} ${ago(p.at)}.</p><button data-unpaste="${p.at}">Undo</button></div>`; };
// ---- Adjust the day: when a pass time moves, offer an order that fits it ----
const dayOfRide = id => T.B.find(b => b[1] === id)[4];
// Asks about each day that no longer fits, one at a time. `done` says what was saved; `back` takes the time change back too.
function askDay(ds, done, back) {
  refill(); const d = ds.find(x => A.misfits(x).length && !A.kept(x)); if (!d) return done?.();
  const v = A.solve(d), c = v && A.compare(d, v); if (c && !c.moved.length && !c.gone.length) { A.use(d, v); refill(); return askDay(ds, done, back); } // nothing to move, it fits during another stop
  adjustDay(d, () => askDay(ds.filter(x => x !== d), done, back), back);
}
function adjustDay(d, after, back) {
  refill(); const bad = A.misfits(d), v = bad.length && A.solve(d), day1 = T.D[d - 1].w, seen = A.stamp(d); let chose = false;
  if (!bad.length) { toast(`${day1} already fits`); return; }
  const what = `<p>${bad.map(x => `<b>${esc(x.n)}</b> is now ${whole(R.span2(x.r))}.`).join('<br>')}</p>`;
  if (!v) return sheet(`<h2>This doesn't fit ${esc(day1)}</h2>${what}<p>There's no good way to fit ${bad.length > 1 ? 'these' : 'it'} around your other passes, dinner and the fireworks. Your pass is saved, and the day stays as it was.</p><div class="row even"><button class="go" data-no="1">OK</button><button class="line" data-ed="${bad[0].id}">Change time</button></div>`, e => {
    const q = e.target.closest('button')?.dataset; if (!q || chose) return; if (q.no) { chose = true; A.keep(d); shut(after); } if (q.ed) editRide(q.ed);
  });
  const c = A.compare(d, v), row = r => `<div class="mv"><b>${esc(r.n)}</b><p>${r.from ? `<span class="s">Was ${r.from}, now</span> ` : '<span class="s">New stop at</span> '}<b class="nb">${r.tm}</b></p></div>`;
  sheet(`<h2>Adjust ${esc(day1)}?</h2>${what}<h3>What moves</h3>${c.moved.map(row).join('')}${c.gone.map(i => `<div class="mv"><b>${esc(i.n)}</b><p>Comes off the day</p></div>`).join('')}${c.during.map(([a, b]) => `<div class="mv"><b>${esc(a)}</b><p>Fits during ${esc(b)}</p></div>`).join('')}
<div class="folds">${fold('newday', 'See the whole day', `<ol class="nd">${c.rows.map(r => `<li><b class="nb">${r.tm}</b> ${esc(r.n)}</li>`).join('')}</ol>`)}</div>
<div class="row even stick"><button class="go" data-use="1">Use this plan</button><button class="line" data-no="1">Keep old plan</button></div>`, e => {
    const q = e.target.closest('button')?.dataset; if (!q || chose) return;
    if (q.no) { chose = true; A.keep(d); buzz(); shut(after); }
    if (q.use) {
      if (A.stamp(d) !== seen) { toast('Something just changed. Check again.'); return adjustDay(d, after, back); }
      chose = true; const un = A.use(d, v); buzz(); shut(() => { refill(); render(); if (tab === 'today') { day = d; render(); } toast(`${day1} updated`, 'Undo', () => { if (!un()) return toast('Someone changed it since.'); back?.(); refill(); render(); }); });
    }
  });
}
const fitLook = d => A.misfits(d).length && !A.kept(d) ? `<button class="wide" data-fit="${d}">Fit the new pass time into the day</button>` : '';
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
    view.innerHTML = `<div class="pad">${back}<h1>Who's this?</h1><p class="s">So the others know whose phone it is.</p><div class="who">${T.people.map(p => `<button data-name="${esc(p)}">${duck(T.people.indexOf(p), 58)}<b>${esc(p)}</b></button>`).join('')}</div></div>`; return;
  }
  const mem = Object.entries(S.sh).filter(([k, e]) => k.startsWith('m:') && e.v).sort((a, b) => b[1].at - a[1].at), meet = get('meet');
  const seen = {}, people = mem.filter(([, e]) => !seen[e.v.name] && (seen[e.v.name] = 1));
  const log = Object.entries(S.sh).filter(([k, e]) => /^(done|skip|time|ride):/.test(k) && e.v && e.by).sort((a, b) => b[1].at - a[1].at).slice(0, 8);
  const line = ([k, e]) => { const [q, id] = k.split(':'); if (q === 'ride') return `${e.v.un ? 'undid a change. ' : 'changed '}${T.B.find(b => b[1] === id)?.[2]}${e.v.un ? ' is' : ' to'} ${R.say(e.v.base ? R.plan(id) : e.v)}`; return q === 'time' ? `booked ${T.B.find(b => b[1] === id)?.[2]} for ${fmt(e.v)}` : `${q === 'done' ? 'finished' : 'skipped'} ${stopById(id)?.n}`; };
  view.innerHTML = `<div class="pad">${back}<h1>Family</h1><p class="s">${{ on: 'Up to date.', connecting: 'Connecting.', offline: 'No signal. Changes will send when you\'re back.', off: 'Sharing isn\'t switched on yet, so this is only on your phone.', error: 'Can\'t reach the family right now. Trying again.' }[sync.state]}</p>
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

// ---- More: everything that isn't needed all day ----
function more() {
  const pk = packList().flatMap(k => k[1]), pr = preList(), met = get('meet');
  const row = (k, ic, n, sub, go1) => `<button data-${go1 ? 'go' : 'open'}="${k}"><img src="art/${ic}.webp" alt=""><span><b>${n}</b><span class="s">${esc(sub)}</span></span>${CHEV}</button>`;
  view.innerHTML = `<div class="pad"><h1>More</h1><div class="mlist">${row('family', 'd-lagoon', 'Family', met ? `Meet at ${met.n}` : 'Status and meeting spot', 1)}${row('guide', 'd-globe', 'Guide', 'Food, tips and search', 1)}${row('pack', 'd-bags', 'Packing list', `${ticked(pk)} of ${pk.length} packed`)}${row('pre', 'd-fly', 'Before you go', `${ticked(pr)} of ${pr.length} done`)}${row('pass', 'd-nations', 'World Showcase', `${Object.values(S.me.pass).filter(Boolean).length} of ${T.C.length} stamped`)}${row('memories', 'd-castle', 'Memories', pics.length ? `${pics.length} ${pics.length === 1 ? 'photo' : 'photos'}` : 'Your photos', 1)}<button data-sun="1">${SUN}<span><b>${S.me.sun ? 'Show the art again' : 'Bright sun mode'}</b><span class="s">${S.me.sun ? 'Back to the pictures' : 'Bigger, black on white'}</span></span></button></div></div>`;
}

// ---- Guide, packing, passport, search ----
let ask = '';
const ticked = l => l.filter(x => S.me.pack[x[0]]).length;
const preList = () => T.pre.map((t, i) => ['pre' + i, t]);
function guide() {
  const home = `<button class="mem fdg" data-open="food"><img src="art/d-supper.webp" alt=""><span><b>Food</b><span class="s">What to eat, every day</span></span></button><h2 class="sech">Good to know</h2><div class="list">${T.SX.map(g => `<details><summary>${esc(g[0])}</summary>${g[1].map(tip).join('')}</details>`).join('')}</div>`;
  const find = () => {
    const q = ask.trim().toLowerCase(); if (q.length < 2) return home;
    const hit = a => a.join(' ').toLowerCase().includes(q);
    const st = T.D.flatMap(d => d.i.flatMap(i => { const e = [['', i.b], ['Plan B: ', i.alt || ''], ...Object.entries(i.x || {}).map(([k, v]) => [(T.LB[k] || k) + ': ', v])], h = e.find(x => x[1].toLowerCase().includes(q)); return h || i.n.toLowerCase().includes(q) ? [[i, d, h ? h[0] + h[1] : i.b]] : []; })).slice(0, 14);
    const tp = T.SX.flatMap(g => g[1].map(t => [...t, g[0]])).filter(hit).slice(0, 20), rd = T.R.filter(r => hit([r[3], r[4]])), fd = F.find(q);
    return `<div class="list res">${(st.map(([i, d, t]) => `<button class="it two" data-stop="${i.id}"><span><b>${esc(i.n)}</b>${esc(t)}</span><span class="n s">${esc(d.w.slice(0, 3))}</span></button>`).join('') + (fd.length ? `<h3 class="fh">Food (${fd.length})</h3>${fd.slice(0, 12).join('')}${fd.length > 12 ? `<details class="fa"><summary>${fd.length - 12} more</summary><div class="in">${fd.slice(12).join('')}</div></details>` : ''}` : '') + rd.map(r => tip([r[3], r[4]])).join('') + tp.map(tip).join('')) || '<p>Nothing for that. Try a shorter word.</p>'}</div>`;
  };
  const was = new Set([...view.querySelectorAll('#res details[open]>summary')].map(e => e.textContent)); // whatever is open stays open when the page updates
  view.innerHTML = `<div class="pad">${back}<h1>Guide</h1><input type="search" id="q" placeholder="Search: blister, water, castle" aria-label="Search everything" value="${esc(ask)}"><div id="res">${find()}</div></div>`;
  view.querySelectorAll('#res details').forEach(d => { if (was.has(d.firstElementChild.textContent)) d.open = true; });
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
    setPark: k => { park = k; mapView = null; render(); }, setFilter: f => { mapF = f; mapView = null; render(); }, openStop, toast, sheet, rides: () => go('rides')
  });
  mapView = null;
}
const nextFor = k => { const d = T.D.findIndex((x, i) => i + 1 === day && x.i.some(s => parkOf(s) === k)) + 1; const i = d && stops(d).find(s => !over(s) && parkOf(s) === k && spot(s)); return i ? { id: i.id, n: i.n, p: spot(i), tm: i.tm } : null; };

// ---- shell ----
const TI = Object.fromEntries(Object.entries({ today: 'M4 11l8-7 8 7v9h-5v-6H9v6H4z', map: 'M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2zM9 4v14M15 6v14', passes: 'M13 3L5 14h6l-1 7 8-11h-6z', more: 'M4 7h16M4 12h16M4 17h16' }).map(([k, d]) => [k, `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`]));
const TABS = { today: ['Today', 'today', today], map: ['Map', 'map', map], passes: ['Passes', 'passes', passes], more: ['More', 'more', more] };
const SUB = { rides: [rides, 'map'], family: [family, 'more'], guide: [guide, 'more'], memories: [memories, 'more'] }; // pages inside a tab
// What still needs doing in Passes, shown as a number on the tab.
const todo = () => T.D.filter((_, i) => i + 1 >= now().day && A.misfits(i + 1).length && !A.kept(i + 1)).length + (keepLook(T.keep?.day) ? 1 : 0);
function go(t) { if (t === tab) { view.scrollTo({ top: 0, behavior: 'smooth' }); return; } if (SUB[t]) history.pushState({ sub: 1 }, ''); tab = t; render(); view.scrollTop = 0; }
function render() {
  document.body.classList.toggle('sunny', !!S.me.sun);
  if (!T || sheetEl.open) return;
  document.body.classList.toggle('hb', tab === 'today'); $('bar').hidden = tab !== 'today';
  const a = document.activeElement; if (a && view.contains(a) && /INPUT|TEXTAREA/.test(a.tagName)) return; // never wipe what someone's typing
  const y = view.scrollTop; (SUB[tab] ? SUB[tab][0] : TABS[tab][2])(); view.scrollTop = y;
  document.querySelectorAll('#tabs button').forEach(b => { const o = b.dataset.tab === (SUB[tab] ? SUB[tab][1] : tab); b.classList.toggle('on', o); if (o) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
  const n = todo(), e = $('tabs').querySelector('.bdg'); e.hidden = !n; e.innerHTML = `${n}<span class="sr"> to check</span>`;
}
addEventListener('resize', () => { if (tab === 'today' && $('trail')) { drawTrail($('trail')); fitCard(); } });
document.fonts?.ready.then(() => { if ($('trail')) { drawTrail($('trail')); fitCard(); } });
let q = 0; const soon = () => { if (!q) q = requestAnimationFrame(() => { q = 0; render(); }); };

view.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return; const d = b.dataset;
  if (d.stop) openStop(d.stop);
  else if (d.owl) { buzz(); toast('You found today\'s owl!'); }
  else if (d.day) { day = +d.day; const p = parkOf(nextStop(day) || stops(day)[0]) || parkOf(stops(day).find(parkOf) || {}); if (p) park = p; render(); }
  else if (d.do) mark(d.do, 'done'); else if (d.sk) mark(d.sk, 'skip');
  else if (d.catch) catchUp(d.catch);
  else if (d.fit) adjustDay(+d.fit);
  else if (d.in) scanIn(d.in); else if (d.soon) BN.later(d.soon, false);
  else if (d.got) editRide(d.got, BN.current(day)?.aim || ' ');
  else if (d.none) answer(`${passName(d.none)}: none left`, BN.none(d.from, d.none));
  else if (d.rode) answer(`Rode ${passName(d.rode)}`, BN.rode(d.rode));
  else if (d.later) answer('Saved for later', BN.later(d.later, true));
  else if (d.edit || d.keep) editRide(d.edit || d.keep); else if (d.up) history.back();
  else if (d.send) sendTimes(); else if (d.paste) pasteTimes(); else if (d.unpaste) undoPaste(+d.unpaste);
  else if (d.wx) openWeather(); else if (d.about) about(); else if (d.sun) { setMe('sun', !S.me.sun); view.scrollTop = 0; } else if (d.go) go(d.go);
  else if (d.open) ({ pack: () => packing(), pre: before, pass: passport, food: () => food(day) }[d.open] || (() => go(d.open)))();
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
  if (t.dataset.pk) { setMe('pack', { ...S.me.pack, [t.dataset.pk]: t.checked }); const g = t.closest('details'), c = g?.querySelector('.ct'); if (c) c.textContent = `${g.querySelectorAll('input:checked').length}/${g.querySelectorAll('input').length}`; }
});
$('bar').onclick = e => { const b = e.target.closest('button'); if (b) help(b.dataset.h); };
$('tabs').onclick = e => { const b = e.target.closest('button'); if (b) go(b.dataset.tab); };

let sig = '';
// Put the current ride times into the plan's sentences, whenever one changes.
function refill() { const n = T.B.map(b => R.say(R.ride(b[1]))).join() + A.sig(); if (n === sig) return; sig = n; T = JSON.parse(R.fillIn(T0)); R.useTrip(T); BN.useNext(T); F.useFood(T); A.apply(T); }
async function begin({ trip, room }) {
  T0 = JSON.stringify(trip); T = trip; R.useTrip(T); BN.useNext(T); F.useFood(T); refill(); setClock(T.tz, T.start);
  PK = await fetch('data/parks.json').then(r => r.json()).catch(() => ({}));
  const n = now(); liveDay = n.day >= 1 && n.day <= T.D.length ? n.day : 0; day = liveDay || 2;
  if (n.day <= 1) day = liveDay || 1;
  park = parkOf(stops(day).find(parkOf) || {}) || 'ep';
  $('tabs').innerHTML = Object.entries(TABS).map(([k, v]) => `<button data-tab="${k}">${TI[v[1]]}<span>${v[0]}</span>${k === 'passes' ? '<i class="bdg" hidden></i>' : ''}</button>`).join('');
  $('tabs').hidden = false; $('bar').innerHTML = helpBar(); view.classList.remove('full');
  pics = await photos.all().catch(() => []);
  render(); onChange(() => { refill(); soon(); }); onGeo(() => /^(today|map|family)$/.test(tab) && soon()); // only pages that show distances follow the phone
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
