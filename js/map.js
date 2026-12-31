// Offline park maps drawn from OpenStreetMap shapes that ship with the app.
import { $, esc, geo, locate, metres, walk } from './core.js';

export const KIND = { next: ['Next stop', '#c2415c'], wc: ['Bathrooms', '#2a6f97'], food: ['Food', '#b0620a'], sit: ['Rest', '#56772b'], ride: ['Rides', '#84489a'] };
const dark = () => matchMedia('(prefers-color-scheme:dark)').matches;
const PAINT = {
  area: ['#EEF4E6', '#1c3a35'], green: ['#C9D8B7', '#28504a'], water: ['#b5d3dc', '#1f5064'], plaza: ['#F9F6EE', '#3d5450'],
  building: ['#F1D9DB', '#4b5f6b'], path: ['#fbf3df', '#5a6f69']
};
const cache = {};
const load = k => cache[k] ||= fetch(`data/map-${k}.json`).then(r => { if (!r.ok) throw new Error(r.status); return r.json(); }).catch(e => { delete cache[k]; throw e; });

let full = null, map = null, lands = [], spots = [], at = null, layer = null, youDot = null, opt = null, shown = null;
const dot = (c, s, cls = 'pin') => L.divIcon({ className: '', html: `<div class="${cls}" style="width:${s}px;height:${s}px;${cls === 'you' ? '' : `background:${c}`}"></div>`, iconSize: [s, s] });

// Fill the open part of the screen with the part of the park guests walk in, not the land around it.
function fit() {
  const v = [...full.places.filter(p => p.t !== 'sit').map(p => p.p), ...full.lands.map(l => l[1])], cut = i => { const a = v.map(p => p[i]).sort((x, y) => x - y); return [a[Math.floor(a.length * .01)], a[Math.ceil(a.length * .99) - 1]]; }, [a, b] = cut(0), [c, d] = cut(1);
  map.fitBounds([[a, c], [b, d]], { paddingTopLeft: [20, $('mtop').offsetHeight + $('mtop').offsetTop + 12], paddingBottomRight: [20, 76], animate: false });
}

export async function mountMap(view, o) {
  opt = o;
  if (!view.querySelector('#map')) {
    map?.remove(); map = null; at = null;
    view.innerHTML = `<div id="mapw"><div id="map"></div><div id="low"><div class="chips" id="mf"></div><div id="nh"><h3></h3><button id="rd"><img src="art/i-rides.webp" alt="">Rides and waits</button><button id="wide" aria-pressed="false">Bigger map</button></div><div id="near"></div></div></div><div id="mtop"><div class="chips" id="mp"></div></div><button id="me" aria-label="Find me"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="6"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4"/></svg></button>`;
    $('rd').onclick = () => opt.rides();
    map = L.map('map', { zoomControl: false, attributionControl: true, preferCanvas: true, zoomSnap: .05, minZoom: 14, maxZoom: 20, tap: false });
    map.attributionControl.setPrefix(false).addAttribution('© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap contributors</a>, Overture Maps');
    map.on('zoomend moveend', arrange);
    $('mp').onclick = e => { const k = e.target.closest('button')?.dataset.k; if (k) opt.setPark(k); };
    $('mf').onclick = e => { const k = e.target.closest('button')?.dataset.f; if (k) opt.setFilter(k); };
    $('wide').onclick = () => { const on = $('mapw').classList.toggle('tall'); $('wide').textContent = on ? 'Show list' : 'Bigger map'; $('wide').setAttribute('aria-pressed', on); map.invalidateSize({ animate: false }); fit(); };
    $('me').onclick = () => {
      locate();
      if (!geo.pos) { opt.toast(geo.err || 'Finding you'); return; }
      const p = opt.parks[opt.park]; if (metres(geo.pos, p.c) < 2500) map.setView(geo.pos, 17.25); else opt.toast(`You're ${walk(metres(geo.pos, p.c)).replace('about ', '')} from ${opt.names[opt.park]}.`);
    };
    $('near').onclick = e => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.loc) return $('me').onclick(); const p = shown[b.dataset.i]; if (p.p) map.setView(p.p, 18.5); if (p.id) opt.openStop(p.id); };
  }
  $('mp').innerHTML = Object.entries(o.names).map(([k, v]) => `<button data-k="${k}" class="${k === o.park ? 'on' : ''}" aria-pressed="${k === o.park}">${esc(v)}</button>`).join('');
  $('mf').innerHTML = Object.entries(KIND).map(([k, v]) => `<button data-f="${k}" class="${k === o.filter ? 'on' : ''}" aria-pressed="${k === o.filter}">${v[0]}</button>`).join('');
  $('mp').querySelector('.on')?.scrollIntoView({ block: 'nearest', inline: 'center' });
  let m;
  try { m = await load(o.park); } catch { $('nh').className = 'say'; $('nh').firstChild.textContent = 'This map hasn\'t downloaded'; $('near').innerHTML = '<p>Open the app once with signal, and it stays on your phone.</p>'; return; }
  if (opt !== o || !map) return; // moved on while it loaded
  if (at !== o.park) {
    map.eachLayer(l => map.removeLayer(l)); youDot = null; at = o.park;
    map.setMaxBounds(null); full = m; fit(); map.setMaxBounds(L.latLngBounds(m.b).pad(.6));
    const d = +dark(), canvas = L.canvas({ padding: .4 });
    for (const [k, pts] of m.shapes) {
      const c = PAINT[k][d];
      (k === 'path' ? L.polyline(pts, { renderer: canvas, color: c, weight: 4, interactive: false }) : L.polygon(pts, { renderer: canvas, fillColor: c, fillOpacity: 1, stroke: k === 'building', color: d ? '#6d8491' : '#d3aeb3', weight: 1, interactive: false })).addTo(map);
    }
    lands = m.lands.map(([n, p]) => { const t = L.tooltip({ permanent: true, direction: 'center', className: 'land', interactive: false }).setLatLng(p).setContent(esc(n)).addTo(map), e = t.getElement(); return { n, p, t, w: e.offsetWidth, h: e.offsetHeight, d: L.marker(p, { icon: L.divIcon({ className: 'here', iconSize: [7, 7] }), interactive: false, zIndexOffset: -500 }).addTo(map) }; });
    layer = L.layerGroup().addTo(map);
  }
  const inPark = geo.pos && metres(geo.pos, m.c) < 2500, from = inPark ? geo.pos : o.next?.p || null;
  if (geo.pos) { if (youDot) youDot.setLatLng(geo.pos); else youDot = L.marker(geo.pos, { icon: dot('', 22, 'you'), zIndexOffset: 1000, interactive: false }).addTo(map); }
  // Favorites from the guide come first in ties; the rest is everything OpenStreetMap knows about.
  const f = o.filter, best = o.pins.filter(p => p.k === o.park && p.t === f);
  let list = f === 'next' ? (o.next ? [o.next] : []) : [...best.map(p => ({ ...p, best: 1 })), ...m.places.filter(p => p.t === f && !best.some(q => q.p && metres(q.p, p.p) < 12))];
  list = list.map(p => ({ ...p, d: p.p && from ? metres(from, p.p) : null })).sort((a, b) => (a.d ?? 1e9) - (b.d ?? 1e9) || (b.best || 0) - (a.best || 0));
  shown = list;
  spots = list.map((p, i) => ({ p: p.p, n: p.n, best: p.best, i, c: KIND[f][1], next: f === 'next', solo: f === 'next' })).filter(p => p.p);
  if (o.next && f !== 'next') spots.unshift({ p: o.next.p, n: o.next.n, c: KIND.next[1], next: 1 });
  if (o.focus) map.setView(o.focus, 18, { animate: false });
  arrange();
  $('me').classList.toggle('on', !!geo.pos);
  $('nh').className = f === 'next' && !o.next ? 'say' : '';
  $('nh').firstChild.textContent = f === 'next' ? (o.next ? 'Next stop here' : 'No stops left today') : 'Nearest ' + KIND[f][0].toLowerCase();
  $('near').innerHTML = `<p class="s">${geo.err ? esc(geo.err) : inPark ? 'Walking times from where you are.' : from && f !== 'next' ? `Walking times from ${esc(o.next.n)}, your next stop here.` : 'Walking times show once you\'re in the park.'}</p>${geo.pos || geo.on ? '' : '<div class="row" style="grid-template-columns:1fr"><button class="go" data-loc="1">Use my location</button></div>'}
${list.slice(0, 40).map((p, i) => `<button class="it" data-i="${i}"><span class="dot" style="background:${KIND[f][1]}"></span><span><b>${esc(p.n)}</b><span class="s">${esc([p.note || p.tm || (p.best ? 'From your guide' : ''), p.p ? '' : 'Not pinned on the map.'].filter(Boolean).join('. ').replace(/([.!?])\. /, '$1 '))}</span></span><span class="n s">${p.d !== null && !(f === 'next' && !inPark) ? walk(p.d).replace(' walk', '') : ''}</span></button>`).join('')}`;
}

// ---- pins and labels ----
// Bathrooms and food that sit close together share one numbered pin; tap it to zoom in.
function group(mode) {
  const near = [0, 17, 26, 36, 48, 62][mode], small = mode ? 13 : 18, big = [26, 20, 17][mode] || 17, out = [];
  if (mode >= 6) { // busiest view: one numbered pin per land, right on that land
    for (const p of spots) {
      const l = !p.next && lands.reduce((a, b) => metres(a.p, p.p) <= metres(b.p, p.p) ? a : b), g = l && out.find(q => q.land === l.n);
      if (g) g.all.push(p); else out.push({ c: map.latLngToContainerPoint(l ? l.p : p.p), at: l && l.p, land: l && l.n, next: p.next, all: [p], size: mode === 7 ? 18 : p.next ? 22 : 23 });
    }
    return out;
  }
  for (const p of spots) {
    const c = map.latLngToContainerPoint(p.p), g = near && !p.next && out.find(q => !q.next && Math.hypot(q.c.x - c.x, q.c.y - c.y) < near);
    if (g) g.all.push(p); else out.push({ c, next: p.next, all: [p], size: p.next ? (p.solo ? 30 : 24) : p.best ? big : small });
  }
  for (const g of out) if (g.all.length > 1) g.size = 24;
  return out;
}
function draw(groups) {
  layer.clearLayers();
  for (const g of groups) {
    const p = g.all[0], many = g.all.length > 1, s = g.size;
    L.marker(g.at && many ? g.at : p.p, many ? { icon: L.divIcon({ className: '', html: `<div class="pin many" style="background:${p.c}">${g.all.length}</div>`, iconSize: [s, s] }), title: `${g.all.length} here`, zIndexOffset: 600 } : { icon: dot(p.c, s, 'pin' + (p.next ? ' nx' : '')), title: p.n, zIndexOffset: p.next ? 700 : p.best ? 500 : 0 })
      .on('click', () => { if (many) return map.fitBounds(L.latLngBounds(g.all.map(q => q.p)).pad(.6), { maxZoom: 19 }); if (p.i !== undefined) document.querySelector(`#near [data-i="${p.i}"]`)?.scrollIntoView({ block: 'center', behavior: 'smooth' }); map.panTo(p.p); }).addTo(layer);
  }
  if (opt.meet?.p) L.marker(opt.meet.p, { icon: dot('#ffc21a', 30), title: 'Meet here: ' + opt.meet.n, zIndexOffset: 900 }).bindTooltip('Meet here', { permanent: true, direction: 'top', offset: [0, -14] }).addTo(layer);
}
// Every label touches its own land. Labels never travel: if pins are in the way, the pins shrink, then join up.
const REACH = [4, 7, 10, 13, 15];
function arrange() {
  if (!map || !layer || !lands.length || !$('mtop')) return; // a turn of the phone can land here after leaving the map
  const size = map.getSize(), z = map.getContainer().getBoundingClientRect(), box = id => { const b = $(id).getBoundingClientRect(); return [b.left - z.left - 2, b.top - z.top - 2, b.right - z.left + 2, b.bottom - z.top + 2]; };
  const fixed = [[-99, -99, size.x + 99, box('mtop')[3]], box('me'), [-99, size.y - 24, size.x + 99, size.y + 99], (b => [b.left - z.left - 2, b.top - z.top - 2, size.x + 9, size.y + 9])(map.attributionControl.getContainer().getBoundingClientRect())];
  const hit = (a, b) => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1];
  const all = lands.map(l => ({ ...l, a: map.latLngToContainerPoint(l.p) })), seen = all.filter(l => l.a.x > 0 && l.a.x < size.x && l.a.y > 0 && l.a.y < size.y - 40);
  // Two labels clash if they touch, or if they would swap the order their lands really have.
  const clash = (p, q) => { if (hit(p.r, q.r)) return true; const x = p.a.x - q.a.x, y = p.a.y - q.a.y; return Math.abs(x) > Math.abs(y) ? x * (p.X - q.X) <= 0 : y * (p.Y - q.Y) <= 0; };
  let best = null;
  for (const mode of [0, 1, 2, 3, 4, 5, 6, 7]) {
    const groups = group(mode), pins = groups.map(g => { const r = g.size / 2 + 2; return [g.c.x - r, g.c.y - r, g.c.x + r, g.c.y + r]; });
    if (geo.pos) { const c = map.latLngToContainerPoint(geo.pos); pins.push([c.x - 13, c.y - 13, c.x + 13, c.y + 13]); }
    if (opt.meet?.p) { const c = map.latLngToContainerPoint(opt.meet.p); pins.push([c.x - 46, c.y - 46, c.x + 46, c.y + 16]); }
    const blocked = [...fixed, ...pins], tries = seen.map(l => {
      const w = l.w / 2, h = l.h / 2, c = [];
      for (const gap of [-1, ...REACH, ...(mode >= 6 ? [18, 21] : [])]) for (let k = 0; k < (gap < 0 ? 1 : 36); k++) {
        const x = Math.cos(k * Math.PI / 18), y = Math.sin(k * Math.PI / 18), t = gap < 0 ? 0 : Math.min(w / (Math.abs(x) || 1e-6), h / (Math.abs(y) || 1e-6)) + gap;
        const X = l.a.x + x * t, Y = l.a.y + y * t, r = [X - w, Y - h, X + w, Y + h];
        if (r[0] < 2 || r[2] > size.x - 2 || blocked.some(b => hit(r, b))) continue;
        // it must be nearer its own land than any other
        const far = q => Math.hypot(Math.max(r[0] - q.x, 0, q.x - r[2]), Math.max(r[1] - q.y, 0, q.y - r[3]));
        if (all.some(q => q.n !== l.n && far(q.a) < Math.max(gap, 0) + 1.5)) continue;
        c.push({ r, a: l.a, X, Y, o: [x * t, y * t], cost: Math.max(gap, 0) });
      }
      return { l, c };
    }).sort((a, b) => a.c.length - b.c.length);
    // Place labels one by one; one that needs a taken spot sends the other label to look again.
    let top = null, seed = 7; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647, put = new Map(), wait = tries.filter(t => t.c.length), worth = t => /^World /.test(t.l.n) ? 1 : 3, sum = l => l.reduce((s, t) => s + worth(t), 0), none = sum(tries.filter(t => !t.c.length));
    for (let k = 0; k < 3000; k++) {
      if (!top || none + sum(wait) < top.miss || (none + sum(wait) === top.miss && [...put.values()].reduce((s, c) => s + c.cost, 0) < top.cost)) top = { got: [...put].map(([t, c]) => ({ n: t.l.n, c })), miss: none + sum(wait), cost: [...put.values()].reduce((s, c) => s + c.cost, 0) };
      let t = wait.shift(); if (!t) { if (k > 260) break; const a = [...put.keys()]; t = a[Math.floor(rnd() * a.length)]; if (!t) break; put.delete(t); }
      let pick = null; for (const c of t.c) { let v = c.cost * .04 + rnd() * .5; for (const o of put.values()) if (clash(o, c)) v += 1; if (!pick || v < pick.v) pick = { c, v }; }
      for (const [q, o] of put) if (clash(o, pick.c)) { put.delete(q); wait.push(q); }
      put.set(t, pick.c);
    }
    if (top && (!best || top.miss < best.miss)) best = { ...top, groups };
    if (best && !best.miss) break;
  }
  draw(best ? best.groups : group(0));
  for (const l of lands) {
    const g = best?.got.find(q => q.n === l.n), e = l.t.getElement(); e.style.visibility = g ? '' : 'hidden';
    if (g) { l.t.options.offset = L.point(g.c.o[0], g.c.o[1]); l.t.update(); }
    const d = l.d.getElement(); if (d) d.style.visibility = g ? '' : 'hidden';
  }
}
