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

let map = null, lands = [], pins = [], at = null, layer = null, youDot = null, opt = null, shown = null;
const dot = (c, s, cls = 'pin') => L.divIcon({ className: '', html: `<div class="${cls}" style="width:${s}px;height:${s}px;${cls === 'you' ? '' : `background:${c}`}"></div>`, iconSize: [s, s] });

export async function mountMap(view, o) {
  opt = o;
  if (!view.querySelector('#map')) {
    map?.remove(); map = null; at = null;
    view.innerHTML = `<div id="mapw"><div id="map"></div><div id="near"></div></div><div id="mtop"><div class="chips" id="mp"></div><div class="chips" id="mf"></div></div><button id="me" aria-label="Find me"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="6"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4"/></svg></button>`;
    map = L.map('map', { zoomControl: false, attributionControl: true, preferCanvas: true, zoomSnap: .25, minZoom: 14, maxZoom: 20, tap: false });
    map.attributionControl.setPrefix(false).addAttribution('© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap contributors</a>, Overture Maps');
    map.on('zoomend moveend', placeLabels);
    $('mp').onclick = e => { const k = e.target.closest('button')?.dataset.k; if (k) opt.setPark(k); };
    $('mf').onclick = e => { const k = e.target.closest('button')?.dataset.f; if (k) opt.setFilter(k); };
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
  try { m = await load(o.park); } catch { $('near').innerHTML = '<h3>This map hasn\'t downloaded</h3><p>Open the app once with signal, and it stays on your phone.</p>'; return; }
  if (opt !== o || !map) return; // moved on while it loaded
  if (at !== o.park) {
    map.eachLayer(l => map.removeLayer(l)); youDot = null; at = o.park;
    map.setMaxBounds(null); map.fitBounds(m.b, { paddingTopLeft: [6, $('mtop').offsetHeight + $('mtop').offsetTop], paddingBottomRight: [6, 52], animate: false });
    map.setMaxBounds(L.latLngBounds(m.b).pad(.6));
    const d = +dark(), canvas = L.canvas({ padding: .4 });
    for (const [k, pts] of m.shapes) {
      const c = PAINT[k][d];
      (k === 'path' ? L.polyline(pts, { renderer: canvas, color: c, weight: 4, interactive: false }) : L.polygon(pts, { renderer: canvas, fillColor: c, fillOpacity: 1, stroke: k === 'building', color: d ? '#6d8491' : '#d3aeb3', weight: 1, interactive: false })).addTo(map);
    }
    lands = m.lands.map(([n, p]) => ({ p, t: L.tooltip({ permanent: true, direction: 'center', className: 'land', interactive: false }).setLatLng(p).setContent(esc(n)).addTo(map) }));
    layer = L.layerGroup().addTo(map);
  }
  layer.clearLayers();
  const inPark = geo.pos && metres(geo.pos, m.c) < 2500, from = inPark ? geo.pos : o.next?.p || null;
  if (geo.pos) { if (youDot) youDot.setLatLng(geo.pos); else youDot = L.marker(geo.pos, { icon: dot('', 22, 'you'), zIndexOffset: 1000, interactive: false }).addTo(map); }
  // Favorites from the guide come first in ties; the rest is everything OpenStreetMap knows about.
  const f = o.filter, best = o.pins.filter(p => p.k === o.park && p.t === f);
  let list = f === 'next' ? (o.next ? [o.next] : []) : [...best.map(p => ({ ...p, best: 1 })), ...m.places.filter(p => p.t === f && !best.some(q => q.p && metres(q.p, p.p) < 12))];
  list = list.map(p => ({ ...p, d: p.p && from ? metres(from, p.p) : null })).sort((a, b) => (a.d ?? 1e9) - (b.d ?? 1e9) || (b.best || 0) - (a.best || 0));
  shown = list;
  list.forEach((p, i) => p.p && L.marker(p.p, { icon: dot(KIND[f][1], p.best ? 26 : f === 'next' ? 30 : 18, `pin${f === 'next' ? ' nx' : ''}`), title: p.n, zIndexOffset: p.best ? 500 : 0 }).on('click', () => { document.querySelector(`#near [data-i="${i}"]`)?.scrollIntoView({ block: 'center', behavior: 'smooth' }); map.panTo(p.p); }).addTo(layer));
  if (o.next && f !== 'next') L.marker(o.next.p, { icon: dot(KIND.next[1], 24, 'pin nx'), title: o.next.n }).addTo(layer);
  if (o.meet?.p) L.marker(o.meet.p, { icon: dot('#ffc21a', 30), title: 'Meet here: ' + o.meet.n, zIndexOffset: 900 }).bindTooltip('Meet here', { permanent: true, direction: 'top', offset: [0, -14] }).addTo(layer);
  pins = list.filter(p => p.p).map(p => [p.p, p.best ? 13 : f === 'next' ? 15 : 9]); if (o.next) pins.push([o.next.p, f === 'next' ? 15 : 12]); if (geo.pos) pins.push([geo.pos, 14]);
  if (o.focus) map.setView(o.focus, 18, { animate: false });
  placeLabels();
  $('me').classList.toggle('on', !!geo.pos);
  $('near').innerHTML = `<h3>${f === 'next' ? (o.next ? 'Next stop here' : 'No stops left here today') : 'Nearest ' + KIND[f][0].toLowerCase()}</h3><p class="s">${geo.err ? esc(geo.err) : inPark ? 'Walking times from where you are.' : from && f !== 'next' ? `Walking times from ${esc(o.next.n)}, your next stop here.` : 'Walking times show once you\'re in the park.'}</p>${geo.pos || geo.on ? '' : '<div class="row" style="grid-template-columns:1fr"><button class="go" data-loc="1">Use my location</button></div>'}
${list.slice(0, 40).map((p, i) => `<button class="it" data-i="${i}"><span class="dot" style="background:${KIND[f][1]}"></span><span><b>${esc(p.n)}</b><span class="s">${esc(p.note || p.tm || (p.best ? 'From your guide' : ''))}${p.p ? '' : ' Not pinned on the map.'}</span></span><span class="n s">${p.d !== null && !(f === 'next' && !inPark) ? walk(p.d).replace(' walk', '') : ''}</span></button>`).join('')}`;
}

// Park labels step aside so no pin sits on them. One with nowhere to go waits until you zoom in.
function placeLabels() {
  if (!map || !lands.length) return;
  const used = pins.map(([p, r]) => { const c = map.latLngToContainerPoint(p); return [c.x - r - 2, c.y - r - 2, c.x + r + 2, c.y + r + 2]; });
  const box = $('mtop').getBoundingClientRect(), me = $('me').getBoundingClientRect(), z = map.getContainer().getBoundingClientRect(), size = map.getSize();
  used.push([box.left - z.left, -99, box.right - z.left, box.bottom - z.top + 2], [me.left - z.left - 2, me.top - z.top - 2, me.right - z.left + 2, me.bottom - z.top + 2], [-99, size.y - 50, size.x + 99, size.y + 99]);
  for (const l of lands) {
    const e = l.t.getElement(); if (!e) continue; e.style.visibility = '';
    const c = map.latLngToContainerPoint(l.p), w = e.offsetWidth / 2, h = e.offsetHeight / 2; let ok = null;
    for (const d of [0, 14, 26, 38, 50]) { for (const [x, y] of d ? [[0, -1], [0, 1], [1, 0], [-1, 0], [.8, -.8], [-.8, -.8], [.8, .8], [-.8, .8]] : [[0, 0]]) { const X = c.x + x * d * 1.3, Y = c.y + y * d, r = [X - w, Y - h, X + w, Y + h]; if (r[0] >= 0 && r[2] <= size.x && !used.some(u => r[0] < u[2] && r[2] > u[0] && r[1] < u[3] && r[3] > u[1])) { ok = [x * d * 1.3, y * d, r]; break; } } if (ok) break; }
    if (ok) { l.t.options.offset = L.point(ok[0], ok[1]); l.t.update(); used.push(ok[2]); } else e.style.visibility = 'hidden';
  }
}
