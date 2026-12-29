import { $, esc, S, get, put, setMe, onChange, unlock, unlockSaved, setClock, now, toMin, fmt, span, ago, geo, onGeo, locate, metres, walk } from './core.js';
import { L as LIVE, weather, waits, waitFor, sky } from './live.js';
import { sync, startSync } from './sync.js';
import * as photos from './photos.js';
import { mountMap } from './map.js';

let T, PK = {}, tab = 'today', day = 1, liveDay = 0, park = 'ep', mapF = 'next', pics = [], urls = {}, mapView = null;
const view = $('view'), sheetEl = $('sheet');
const buzz = n => { try { navigator.vibrate?.(n || 12); } catch { /* iPhone has no vibration */ } };
const art = (k, c = 'ar') => `<svg class="${c}" viewBox="0 0 120 120" aria-hidden="true">${T.art[k]}</svg>`;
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
const shut = () => { if (sheetEl.open) history.back(); };
addEventListener('popstate', () => { if (sheetEl.open) sheetEl.close(); });
sheetEl.addEventListener('cancel', e => { e.preventDefault(); shut(); });
sheetEl.addEventListener('close', () => { sheetFn = null; render(); });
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
  const i = stopById(id); put(k + ':' + id, true); buzz();
  toast(k === 'done' ? `Done: ${i.n}` : `Skipped: ${i.n}`, 'Undo', () => { put(k + ':' + id, false); });
};
const undo = id => { for (const k of ['done:', 'skip:']) if (has(k + id)) put(k + id, false); };
const pick = i => { const v = T.views.find(x => x[0] === S.me.who), w = T.W[i.id]; return v && w ? w[v[2]] : null; };
function when(i) {
  const t = now(); if (t.day !== day) return i.tm;
  const m = toMin(i.tm); if (m === null) return i.tm;
  const d = m - t.min;
  return d > 0 ? `${i.tm}, in ${span(d)}` : d > -20 ? `${i.tm}, now` : `${i.tm}, already passed`;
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
function today() {
  const d = T.D[day - 1], a = stops(day), n = nextStop(day), t = now(), wx = LIVE.wx?.days[dateOf(day)], k = a.filter(over).length;
  const until = 1 - t.day, late1 = behind(), dist = n && far(spot(n)), sub = n && T.M[n.id];
  const times = a.flatMap(booked).sort(), late = a.filter(i => !over(i) && i !== n), past = a.filter(over);
  const nowWx = t.day === day && LIVE.wx && Date.now() - LIVE.wx.at < 72e5;
  view.innerHTML = `<div id="hero" style="background:linear-gradient(${T.SKY[day - 1][0]} 45%,${T.SKY[day - 1][1]})">
<div id="days" role="group" aria-label="Days">${T.D.map((q, i) => `<button data-day="${i + 1}" class="${i + 1 === day ? 'on' : ''}" aria-pressed="${i + 1 === day}" aria-label="${q.w}, ${T.NM[i]}"><small>${q.w.slice(0, 3)}</small>${+dateOf(i + 1).slice(-2)}</button>`).join('')}</div>
<div class="hd"><div><h1>${esc(T.NM[day - 1])}</h1><p>${until > 0 ? `${until} ${until === 1 ? 'day' : 'days'} to go` : k ? `${k} of ${a.length} done` : esc(d.t)}</p></div>
${wx ? `<button class="wx" data-wx="1">${nowWx ? `<b>${LIVE.wx.now[0]}°</b>` : ''}<span>${wx.lo}° to ${wx.hi}°</span><br><span>${sky(wx.code)}${wx.rain >= 30 ? `, ${wx.rain}% rain` : ''}</span></button>` : ''}</div>
${n ? art(n.ic).replace('class="ar"', 'id="pic"') : art('fire').replace('class="ar"', 'id="pic"')}</div>
<div id="card">${n ? `<span id="stamp">Done</span><button class="x" data-stop="${n.id}"><p class="a">${esc(when(n))}</p><h2>${esc(n.n)}</h2><p>${esc(pick(n) || n.b)}</p><div class="meta">
${booked(n).map(b => `<span class="tag r">${fmt(b[0])} ${esc(b[1])}</span>`).join('')}${dist !== null && dist !== undefined ? `<span class="tag">${walk(dist)}</span>` : ''}${sub?.[1] ? `<span class="tag">${esc(sub[1])}</span>` : ''}${n.pf ? '<span class="tag w">Bathroom first</span>' : ''}</div></button>
<div class="row"><button class="go" data-do="${n.id}">Done</button><button data-sk="${n.id}">Skip</button></div>${late1 ? `<button data-catch="${late1.id}" style="width:100%;margin-top:9px">Jump to ${esc(late1.n)}</button>` : ''}` : `<h2>That's the day</h2><p>${esc(d.n)}</p>`}</div>
<div class="quick"><button data-find="wc">Bathroom</button><button data-find="food">Food</button><button data-find="sit">Rest</button>${n?.alt ? '<button data-alt="1">Plan B</button>' : ''}${T.BO[day] ? '<button data-bail="1">Bail out</button>' : ''}<button data-menu="1">Guide and lists</button></div>
<div class="chips" style="margin:10px 0 0" role="group" aria-label="Whose picks">${[['', 'Everyone'], ...T.views].map(v => `<button data-who="${v[0]}" class="${(S.me.who || '') === v[0] ? 'on' : ''}" aria-pressed="${(S.me.who || '') === v[0]}">${esc(v[1])}</button>`).join('')}</div>
${times.length ? `<section class="sec"><h3>Booked today</h3>${times.map(x => `<div class="it two"><b>${esc(x[1])}</b><span class="n a">${fmt(x[0])}</span></div>`).join('')}</section>` : ''}
${late.length ? `<section class="sec"><h3>Coming up</h3>${late.map(item).join('')}</section>` : ''}
${past.length ? `<section class="sec"><h3>Finished</h3>${past.map(item).join('')}</section>` : '<section class="sec"></section>'}`;
  const on = view.querySelector('#days .on'); on.parentNode.scrollLeft = on.offsetLeft - on.parentNode.clientWidth / 2 + 27;
  if (n) swipe($('card'), n.id);
}
const item = i => `<button class="it${over(i) ? ' done' : ''}" data-stop="${i.id}">${art(i.ic)}<span><b>${esc(i.n)}</b><span class="s">${esc(pick(i) || T.M[i.id]?.[0] || '')}</span></span><span class="n s">${esc(i.tm)}</span></button>`;
const dateOf = d => new Date(Date.parse(T.start) + (d - 1) * 864e5).toISOString().slice(0, 10);

function swipe(c, id) {
  let x0 = null, y0, dx = 0, go = false;
  c.onpointerdown = e => { x0 = e.clientX; y0 = e.clientY; dx = 0; go = false; };
  c.onpointermove = e => {
    if (x0 === null) return; dx = e.clientX - x0;
    if (!go && Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(e.clientY - y0)) { go = true; c.setPointerCapture(e.pointerId); }
    if (!go) return;
    c.style.transform = `translateX(${dx}px) rotate(${dx / 28}deg)`;
    const s = $('stamp'); s.textContent = dx > 0 ? 'Done' : 'Skip'; s.style.opacity = Math.min(1, Math.abs(dx) / 90);
  };
  const end = () => {
    if (x0 === null) return; x0 = null; if (!go) return;
    c.addEventListener('click', e => { e.stopPropagation(); e.preventDefault(); }, { capture: true, once: true });
    if (Math.abs(dx) > 95) { c.style.transition = 'transform .18s'; c.style.transform = `translateX(${Math.sign(dx) * 120}vw) rotate(${Math.sign(dx) * 14}deg)`; setTimeout(() => mark(id, dx > 0 ? 'done' : 'skip'), 170); }
    else { c.style.transition = 'transform .2s'; c.style.transform = ''; $('stamp').style.opacity = 0; setTimeout(() => { c.style.transition = ''; }, 200); }
  };
  c.onpointerup = end; c.onpointercancel = end;
}

function openStop(id) {
  const i = stopById(id), x = i.x || {}, m = T.M[id], w = T.W[id], p = spot(i), order = [...Object.keys(x).filter(k => k.startsWith('Team')), 'Look for', 'Secret', 'Eat', 'Ride', 'Bathroom', 'Sit', 'Tip'];
  const vs = [...T.views].sort((a, b) => (b[0] === S.me.who) - (a[0] === S.me.who));
  sheet(`<p class="a">${esc(i.tm)}${m ? ' · ' + esc(m[0]) : ''}</p><h2>${esc(i.n)}</h2><p>${esc(i.b)}</p>
${booked(i).map(b => `<div class="box"><b>${fmt(b[0])} ${esc(b[1])}</b></div>`).join('')}
${w ? vs.map(v => `<div class="box"><b>${esc(v[1])}: ${esc(w[v[2]])}</b><br>${esc(w[v[2] + 1])}</div>`).join('') : ''}
<dl>${order.filter(k => x[k]).map(k => `<dt>${esc(T.LB[k] || k)}</dt><dd>${esc(x[k])}</dd>`).join('')}</dl>
${i.alt ? `<div class="box"><b>Plan B</b><br>${esc(i.alt)}</div>` : ''}
<div class="row even">${over(i) ? `<button data-un="${id}">Put it back</button>` : `<button class="go" data-do="${id}">Done</button><button data-sk="${id}">Skip</button>`}${p ? `<button data-show="${id}">Show on map</button>` : ''}<button data-snap="${id}">Add a photo</button></div>`, e => {
    const b = e.target.closest('button')?.dataset; if (!b) return;
    if (b.do || b.sk || b.un) { if (b.un) undo(id); else mark(id, b.do ? 'done' : 'skip'); shut(); }
    if (b.show) { park = parkOf(i); mapF = 'next'; mapView = { focus: p }; shut(); go('map'); }
    if (b.snap) { shut(); go('memories'); addPhoto(id); }
  });
}
function openWeather() {
  const w = LIVE.wx.days[dateOf(day)], c = now();
  sheet(`<h2>${esc(T.D[day - 1].w)}</h2><p class="s">Forecast for the parks, updated ${ago(LIVE.wx.at)}${day - c.day > 6 ? '. This far out, it will change' : ''}.</p>${w.h.filter(h => h[0] >= 7 && h[0] <= 22).map(h => `<div class="it two"><span><b>${h[0] % 12 || 12} ${h[0] < 12 ? 'AM' : 'PM'}</b><span class="s">${sky(h[3])}${h[2] >= 20 ? `, ${h[2]}% rain` : ''}</span></span><span class="n big">${h[1]}°</span></div>`).join('')}`);
}
function bail() {
  const b = T.BO[day];
  sheet(`<h2>Bail out</h2><p>No reasons needed. Your ticket gets you back in the same day.</p><div class="row" style="grid-template-columns:1fr"><button class="go" data-tell="1">Tell the family I'm heading out</button></div><dl><dt>Where to get picked up</dt><dd>${esc(b.p)}</dd><dt>Best time to go</dt><dd>${esc(b.w)}</dd><dt>If you're coming back</dt><dd>${esc(b.b)}</dd><dt>If you feel faint or unwell</dt><dd>Sit down and tell the nearest employee before you try to leave. Nobody unwell rides back alone.</dd></dl>`, async e => {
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
  const pi = PK[park], w = LIVE.wait[park], old = w && Date.now() - w.at > 12e5;
  const list = T.R.filter(r => r[1] === park).map(r => ({ r, w: waitFor(park, rideName(r)) }))
    .sort((a, b) => (!!S.me.fav[b.r[0]] - !!S.me.fav[a.r[0]]) || (!!S.me.rode[a.r[0]] - !!S.me.rode[b.r[0]]) || a.r[2] - b.r[2]);
  const say = q => !q || q.old ? '' : q.st === 'OPERATING' ? (q.min === null ? 'Open' : `<span class="big">${q.min}</span><br>min`) : q.st === 'DOWN' ? 'Down' : q.st === 'REFURBISHMENT' ? 'Closed for work' : 'Closed';
  view.innerHTML = `<div class="pad"><h1>Rides</h1><div class="chips">${Object.entries(T.P).map(([k, v]) => `<button data-park="${k}" class="${k === park ? 'on' : ''}" aria-pressed="${k === park}">${esc(v)}</button>`).join('')}</div>
<p class="s">${w && !old ? `Waits updated ${ago(w.at)}, from ThemeParks.wiki` : LIVE.err['wait-' + park] ? 'Waits won\'t load right now. Check the park\'s own app.' : pi?.wiki ? 'Loading waits' : 'No live waits for this park. Check the park\'s own app.'}</p>
${list.map(({ r, w: q }) => `<button class="it two${S.me.rode[r[0]] ? ' done' : ''}" data-ride="${r[0]}"><span><b>${S.me.fav[r[0]] ? '★ ' : ''}${esc(r[3])}</b><span class="s">${esc(r[4])}</span></span><span class="n a">${say(q)}</span></button>`).join('')}
<h3 style="margin-top:26px">Booked times</h3><p class="s">Type in each time after you book. Everyone's phone gets it.</p>${T.B.map(b => `<label class="ck t"><span style="text-decoration:none;opacity:1"><b>${esc(b[2])}</b><br><span class="s">${esc(T.D[b[4] - 1].w)}. ${esc(b[3])}</span></span><input type="time" id="t-${b[1]}" data-time="${b[1]}" value="${esc(get('time:' + b[1]) || '')}"></label>`).join('')}
${T.notes.map(x => `<div class="tip"><b>${esc(x[0])}</b>${esc(x[1])}</div>`).join('')}</div>`;
  waits(park, pi?.wiki).then(x => x && render());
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
    view.innerHTML = `<div class="pad"><h1>Who's this?</h1><p class="s">So the others know whose phone it is.</p><div class="who">${T.people.map(p => `<button data-name="${esc(p)}"><b>${esc(p)}</b></button>`).join('')}</div></div>`; return;
  }
  const mem = Object.entries(S.sh).filter(([k, e]) => k.startsWith('m:') && e.v).sort((a, b) => b[1].at - a[1].at), meet = get('meet');
  const seen = {}, people = mem.filter(([, e]) => !seen[e.v.name] && (seen[e.v.name] = 1));
  const log = Object.entries(S.sh).filter(([k, e]) => /^(done|skip|time):/.test(k) && e.v && e.by).sort((a, b) => b[1].at - a[1].at).slice(0, 8);
  const line = ([k, e]) => { const [q, id] = k.split(':'); return q === 'time' ? `booked ${T.B.find(b => b[1] === id)?.[2]} for ${fmt(e.v)}` : `${q === 'done' ? 'finished' : 'skipped'} ${stopById(id)?.n}`; };
  view.innerHTML = `<div class="pad"><h1>Family</h1><p class="s">${{ on: 'Up to date.', connecting: 'Connecting.', offline: 'No signal. Changes will send when you\'re back.', off: 'Sharing isn\'t switched on yet, so this is only on your phone.', error: 'Can\'t reach the family right now. Trying again.' }[sync.state]}</p>
<div class="box" style="background:var(--aqua);color:var(--bg)">${meet ? `<p><b>Meet here${meet.tm ? ` at ${fmt(meet.tm)}` : ''}</b></p><h2 style="margin:4px 0">${esc(meet.n)}</h2><p>${esc(S.sh.meet.by)} set this ${ago(S.sh.meet.at)}${far(meet.p) !== null ? `. ${walk(far(meet.p))} for you` : ''}</p>` : '<h2>No meeting spot</h2><p>Pick one when you split up, for when texts don\'t send.</p>'}</div>
<div class="row even"><button class="go" data-meet="1">${meet ? 'Change it' : 'Set a spot'}</button>${meet ? '<button data-unmeet="1">Clear it</button>' : ''}${meet?.p ? '<button data-meetmap="1">Show on map</button>' : ''}</div>
<h3 style="margin-top:26px">Tell everyone</h3><div class="chips">${['All good', 'On my way', 'Need a break', 'Running late', 'Heading out'].map(x => `<button data-st="${x}" class="${get('m:' + S.me.dev)?.st === x ? 'on' : ''}">${x}</button>`).join('')}</div>
<div class="who">${people.map(([, e]) => `<div><b>${esc(e.v.name)}${e.v.name === S.me.name ? ' (you)' : ''}</b>${esc(e.v.st || 'Joined')}<br><span class="s">${ago(e.at)}</span></div>`).join('')}</div>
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
  view.innerHTML = `<div class="pad"><h1>Memories</h1><p class="s">Photos you add stay on this phone. Keep the originals in your camera roll.</p><label class="go"><span>Add photos</span><input type="file" id="pf" accept="image/*" multiple></label>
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
function menu() {
  const items = packList(), n = items.flatMap(k => k[1]).filter(x => S.me.pack[x[0]]).length;
  sheet(`<h2>Guide and lists</h2><input type="search" id="q" placeholder="Search: blister, water, castle" aria-label="Search everything" style="margin-top:14px"><div id="res"><button class="it two" data-m="pack"><b>Packing list</b><span class="n s">${n} of ${items.flatMap(k => k[1]).length}</span></button><button class="it two" data-m="pass"><b>World Showcase passport</b><span class="n s">${Object.values(S.me.pass).filter(Boolean).length} of ${T.C.length}</span></button>${T.SX.map(g => `<details><summary>${esc(g[0])}</summary>${g[1].map(tip).join('')}</details>`).join('')}</div>`, e => {
    const b = e.target.closest('[data-m],[data-stop]'); if (!b) return;
    if (b.dataset.stop) openStop(b.dataset.stop); else ({ pack: packing, pass: passport })[b.dataset.m]();
  });
  const home = $('res').innerHTML;
  $('q').oninput = () => {
    const q = $('q').value.trim().toLowerCase(); if (q.length < 2) { $('res').innerHTML = home; return; }
    const hit = a => a.join(' ').toLowerCase().includes(q);
    const st = T.D.flatMap(d => d.i.map(i => [i, d])).filter(([i]) => hit([i.n, i.b, ...Object.values(i.x || {})])).slice(0, 12);
    const tp = T.SX.flatMap(g => g[1].map(t => [...t, g[0]])).filter(hit).slice(0, 20), rd = T.R.filter(r => hit([r[3], r[4]]));
    $('res').innerHTML = (st.map(([i, d]) => `<button class="it two" data-stop="${i.id}"><b>${esc(i.n)}</b><span class="n s">${esc(d.w)}</span></button>`).join('') + rd.map(r => tip([r[3], r[4]])).join('') + tp.map(tip).join('')) || '<p style="margin-top:16px">Nothing for that. Try a shorter word.</p>';
  };
}
const tip = t => `<div class="tip"><b>${esc(t[0])}</b>${esc(t[1])}</div>`;
const packList = () => [...T.KL.map(k => [k[0], k[2].map((t, i) => [k[1] + i, t])]), ...(S.me.mine.length ? [['Yours', S.me.mine]] : [])];
function packing() {
  sheet(`<h2>Packing list</h2>${packList().map(k => `<details><summary>${esc(k[0])}</summary>${k[1].map(x => `<label class="ck"><input type="checkbox" data-pk="${esc(x[0])}" ${S.me.pack[x[0]] ? 'checked' : ''}><span>${esc(x[1])}</span></label>`).join('')}</details>`).join('')}<form id="af" class="row"><input type="text" id="an" placeholder="Add your own" aria-label="Add your own item" maxlength="80"><button class="go">Add</button></form>`);
  $('af').onsubmit = e => { e.preventDefault(); const t = $('an').value.trim(); if (t) { setMe('mine', [...S.me.mine, ['u' + Date.now(), t]]); packing(); } };
}
function passport() {
  const SP = ['Not yet', 'Snack', 'Half a drink', 'Full drink'];
  sheet(`<h2>World Showcase passport</h2><p>Tap a country to stamp it.</p><div class="who">${T.C.map((c, i) => `<button data-c="${i}" style="${S.me.pass[i] ? 'background:var(--go);color:#fff' : ''}"><b>${esc(c)}</b>${SP[S.me.pass[i] || 0]}</button>`).join('')}</div>`, e => {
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
const TABS = { today: ['Today', '<path d="M4 6h16v14H4zM4 10h16M8 3v4M16 3v4"/>', today], map: ['Map', '<path d="M12 21s7-6.5 7-11.5a7 7 0 10-14 0C5 14.500 12 21 12 21z"/><circle cx="12" cy="9.500" r="2.500"/>', map], rides: ['Rides', '<path d="M3 20V9q4-7 8 0t10 1v10M7 20V7M12 20V11M17 20v-8"/>', rides], family: ['Family', '<circle cx="8" cy="8" r="3.500"/><circle cx="17" cy="9" r="2.500"/><path d="M2 20q0-6 6-6t6 6M15 14q6-1 7 5"/>', family], memories: ['Memories', '<path d="M3 7h5l2-3h4l2 3h5v13H3z"/><circle cx="12" cy="13" r="4"/>', memories] };
function go(t) { if (t === tab) { view.scrollTo({ top: 0, behavior: 'smooth' }); return; } tab = t; render(); view.scrollTop = 0; }
function render() {
  if (!T || sheetEl.open) return;
  const a = document.activeElement; if (a && view.contains(a) && /INPUT|TEXTAREA/.test(a.tagName)) return; // never wipe what someone's typing
  const y = view.scrollTop; TABS[tab][2](); view.scrollTop = y;
  document.querySelectorAll('#tabs button').forEach(b => { const o = b.dataset.tab === tab; b.classList.toggle('on', o); if (o) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
}
let q = 0; const soon = () => { if (!q) q = requestAnimationFrame(() => { q = 0; render(); }); };

view.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return; const d = b.dataset;
  if (d.day) { day = +d.day; const p = parkOf(nextStop(day) || stops(day)[0]) || parkOf(stops(day).find(parkOf) || {}); if (p) park = p; render(); }
  else if (d.stop) openStop(d.stop);
  else if (d.do) mark(d.do, 'done'); else if (d.sk) mark(d.sk, 'skip');
  else if (d.catch) catchUp(d.catch);
  else if (d.find) { mapF = d.find; go('map'); }
  else if (d.alt) { const n = nextStop(day); sheet(`<h2>Plan B</h2><p class="a">${esc(n.n)}</p><p>${esc(n.alt)}</p>`); }
  else if (d.bail) bail(); else if (d.menu) menu(); else if (d.wx) openWeather();
  else if ('who' in d) setMe('who', d.who);
  else if (tab === 'rides' && d.park) { park = d.park; render(); }
  else if (d.ride) openRide(d.ride);
  else if (d.name) { S.me.name = d.name; const v = T.views.find(x => x[1] === d.name); if (v) S.me.who = v[0]; status('All good'); }
  else if (d.rename) setMe('name', ''); else if (d.st) { status(d.st); buzz(); }
  else if (d.meet) setMeet(); else if (d.unmeet) put('meet', null);
  else if (d.meetmap) { const p = meetPos(), k = Object.keys(PK).sort((a, z) => metres(PK[a].c, p) - metres(PK[z].c, p))[0]; park = k; mapView = { focus: p }; go('map'); }
  else if (d.pic) openPic(d.pic);
});
document.addEventListener('change', e => {
  const t = e.target;
  if (t.dataset.time) { put('time:' + t.dataset.time, t.value || null); }
  if (t.dataset.pk) setMe('pack', { ...S.me.pack, [t.dataset.pk]: t.checked });
});
$('tabs').onclick = e => { const b = e.target.closest('button'); if (b) go(b.dataset.tab); };

async function begin({ trip, room }) {
  T = trip; setClock(T.tz, T.start);
  PK = await fetch('data/parks.json').then(r => r.json()).catch(() => ({}));
  const n = now(); liveDay = n.day >= 1 && n.day <= T.D.length ? n.day : 0; day = liveDay || 2;
  if (n.day <= 1) day = liveDay || 1;
  park = parkOf(stops(day).find(parkOf) || {}) || 'ep';
  $('tabs').innerHTML = Object.entries(TABS).map(([k, v]) => `<button data-tab="${k}"><svg viewBox="0 0 24 24" aria-hidden="true">${v[1]}</svg>${v[0]}</button>`).join('');
  $('tabs').hidden = false; view.classList.remove('full');
  pics = await photos.all().catch(() => []);
  render(); onChange(soon); onGeo(soon);
  if (S.me.loc) locate();
  weather().then(x => x && render());
  startSync(room, soon).catch(() => { sync.state = 'error'; soon(); });
  setInterval(() => { if (document.hidden) return; const d = now().day; if (d !== liveDay && d >= 1 && d <= T.D.length) { liveDay = day = d; } if (tab === 'today' || tab === 'rides') render(); weather().then(x => x && render()); }, 6e4);
}
function lock(msg = '') {
  const alone = navigator.standalone || matchMedia('(display-mode:standalone)').matches, ios = /iPhone|iPad/.test(navigator.userAgent);
  view.className = 'full';
  view.innerHTML = `<form class="lock"><img src="icons/icon-512.png" alt="">${alone ? '' : `<div class="hint"><b>Install it first</b><br>${ios ? 'In Safari, tap Share, then Add to Home Screen. Open it from there and enter the code.' : 'In Chrome, open the menu and tap Install app or Add to Home screen. <button type="button" id="inst" hidden>Install</button>'}</div>`}<h1>Trail Days</h1><p>Enter your family code. You only do this once.</p><input id="code" aria-label="Family code" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="XXXX-XXXX-XXXX-XXXX"><button class="go">Open</button><p role="alert" id="msg">${msg}</p></form>`;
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
