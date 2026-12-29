// Offline park maps drawn from OpenStreetMap shapes that ship with the app.
import { $, esc, geo, locate, metres, walk } from './core.js';

export const KIND = { next: ['Next stop', '#d0371f'], wc: ['Bathrooms', '#0b6b78'], food: ['Food', '#b35a00'], sit: ['Rest', '#5a3a78'], ride: ['Rides', '#b0246b'] };
const dark = () => matchMedia('(prefers-color-scheme:dark)').matches;
const PAINT = {
  area: ['#e9f3d8', '#24382f'], green: ['#b9dea0', '#2c4a3a'], water: ['#93d3e6', '#1d4f63'], plaza: ['#fbeed2', '#4a4152'],
  building: ['#d9cbe2', '#54486a'], path: ['#fbeed2', '#6a5d74']
};
const cache = {};
const load = k => cache[k] ||= fetch(`data/map-${k}.json`).then(r => { if (!r.ok) throw new Error(r.status); return r.json(); }).catch(e => { delete cache[k]; throw e; });

let map = null, at = null, layer = null, youDot = null, opt = null, shown = null;
const dot = (c, s, cls = 'pin') => L.divIcon({ className: '', html: `<div class="${cls}" style="width:${s}px;height:${s}px;${cls === 'you' ? '' : `background:${c}`}"></div>`, iconSize: [s, s] });

export async function mountMap(view, o) {
  opt = o;
  if (!view.querySelector('#map')) {
    map?.remove(); map = null; at = null;
    view.innerHTML = `<div id="mapw"><div id="map"></div><div id="near"></div></div><div id="mtop"><div class="chips" id="mp"></div><div class="chips" id="mf"></div></div><button id="me" aria-label="Find me"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="6"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4"/></svg></button>`;
    map = L.map('map', { zoomControl: false, attributionControl: true, preferCanvas: true, zoomSnap: .25, minZoom: 14, maxZoom: 20, tap: false });
    map.attributionControl.setPrefix(false).addAttribution('© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap contributors</a>, Overture Maps');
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
    map.setMaxBounds(null); map.fitBounds(m.b, { padding: [6, 6], animate: false });
    map.setMaxBounds(L.latLngBounds(m.b).pad(.6));
    const d = +dark(), canvas = L.canvas({ padding: .4 });
    for (const [k, pts] of m.shapes) {
      const c = PAINT[k][d];
      (k === 'path' ? L.polyline(pts, { renderer: canvas, color: c, weight: 4, interactive: false }) : L.polygon(pts, { renderer: canvas, fillColor: c, fillOpacity: 1, stroke: k === 'building', color: d ? '#7b6d92' : '#b7a5c4', weight: 1, interactive: false })).addTo(map);
    }
    for (const [n, p] of m.lands) L.tooltip({ permanent: true, direction: 'center', className: 'land', interactive: false }).setLatLng(p).setContent(esc(n)).addTo(map);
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
  if (o.focus) map.setView(o.focus, 18, { animate: false });
  $('me').classList.toggle('on', !!geo.pos);
  $('near').innerHTML = `<h3>${f === 'next' ? (o.next ? 'Next stop here' : 'No stops left here today') : 'Nearest ' + KIND[f][0].toLowerCase()}</h3><p class="s">${geo.err ? esc(geo.err) : inPark ? 'Walking times from where you are.' : from && f !== 'next' ? `Walking times from ${esc(o.next.n)}, your next stop here.` : 'Walking times show once you\'re in the park.'}</p>${geo.pos || geo.on ? '' : '<div class="row" style="grid-template-columns:1fr"><button class="go" data-loc="1">Use my location</button></div>'}
${list.slice(0, 40).map((p, i) => `<button class="it" data-i="${i}"><span class="dot" style="background:${KIND[f][1]}"></span><span><b>${esc(p.n)}</b><span class="s">${esc(p.note || p.tm || (p.best ? 'From your guide' : ''))}${p.p ? '' : ' Not pinned on the map.'}</span></span><span class="n s">${p.d !== null && !(f === 'next' && !inPark) ? walk(p.d).replace(' walk', '') : ''}</span></button>`).join('')}`;
}
