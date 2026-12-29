// The picture at the top of each day, the four ducks, and the long trail map of the day's stops.
const SKY = [['#f8c3b3', '#fbe9d3'], ['#9ed3e6', '#e8f5e6'], ['#a8c5ea', '#f1e8f5'], ['#ffd88c', '#fdf1d3'], ['#f7b699', '#fbe6c9'], ['#b4b7ec', '#eee1f4'], ['#a3dae6', '#fdefce']];
const NIGHT = ['#1b2a50', '#57568c'];
const SOFT = { '#d63d25': '#e0705f', '#0b6b78': '#3f8289', '#231733': '#2c3f4a', '#33244a': '#3a4a5c', '#d9cfe6': '#dde3ee' };
export const soften = s => s.replace(/#[0-9a-f]{6}/g, c => SOFT[c] || c);

export const duck = (n, size = 34) => `<img class="duck" src="art/duck-${n}.webp" width="${size}" height="${Math.round(size * .933)}" alt="">`;
const cloud = (x, y, s, o) => `<path transform="translate(${x} ${y}) scale(${s})" opacity="${o}" fill="#fff" d="M8 30a10 10 0 010-20 16 16 0 0130-4 13 13 0 0121 5 10 10 0 01-1 19z"/>`;
const tree = (x, y, s, a, b) => `<g transform="translate(${x} ${y}) scale(${s})"><path stroke="#8a664d" stroke-width="4" stroke-linecap="round" d="M0 0v-18"/><path fill="${a}" d="M0-52q17 3 16 20-2 17-16 17t-16-17q-1-17 16-20z"/><path fill="${b}" d="M0-52q17 3 16 20-2 17-16 17 11-12 0-37z"/></g>`;
const flower = (x, y, c) => `<path stroke="#7fae78" stroke-width="1.500" d="M${x} ${y}v7"/><circle cx="${x}" cy="${y}" r="2.600" fill="${c}"/><circle cx="${x}" cy="${y}" r="1" fill="#fff"/>`;

// Where the trail runs, from 0 to 1.
const trail = t => [48 + 294 * t, 262 + 8 * Math.sin(t * Math.PI * 2.2)];

// parts: [drawing, x, ground, scale]; marks: 'done' | 'skip' | '' per stop; at: which stop the ducks are at
function drawn({ day = 0, night = false, parts = [], art = {}, marks = [], at = 0 }) {
  const sky = night ? NIGHT : SKY[day], far = night ? '#34586a' : '#b9dab0', mid = night ? '#28494f' : '#93c48d', midB = night ? '#1f3d43' : '#7db37b';
  const n = marks.length, pos = i => trail(n > 1 ? i / (n - 1) : .5), [dx, dy] = pos(Math.min(at, Math.max(0, n - 1)));
  const lead = Math.max(96, Math.min(330, dx));
  const orb = night
    ? '<circle cx="96" cy="172" r="21" fill="#fff3c9"/><circle cx="90" cy="167" r="3" fill="#ecdca6"/><circle cx="104" cy="163" r="2" fill="#ecdca6"/><path d="M89 174q3 3 6 0M99 174q3 3 6 0M95 181q3 2 5 0" fill="none" stroke="#8c7a50" stroke-width="1.500" stroke-linecap="round"/>'
    : '<circle cx="96" cy="176" r="33" fill="#fff6d2" opacity=".6"/><circle cx="96" cy="176" r="23" fill="#ffd66b"/><path d="M87 174q3 3 6 0M99 174q3 3 6 0M93 181q3 3 6 0" fill="none" stroke="#9a6a1d" stroke-width="1.700" stroke-linecap="round"/><circle cx="84" cy="180" r="3" fill="#f7a08c" opacity=".7"/><circle cx="108" cy="180" r="3" fill="#f7a08c" opacity=".7"/>';
  const stars = night ? [[152, 152], [176, 176], [204, 146], [228, 168], [252, 142], [372, 160], [14, 172], [40, 150], [130, 144], [-60, 80], [-120, 140], [450, 70], [500, 130]].map(([x, y], i) => `<circle cx="${x}" cy="${y}" r="${1 + i % 3 * .5}" fill="#fff" opacity=".85"/>`).join('') : '';
  return `<svg viewBox="0 60 390 230" aria-hidden="true">${stars}${orb}
${cloud(146, 141, .62, night ? .12 : .85)}${cloud(-70, 150, 1, night ? .1 : .7)}${cloud(400, 120, 1.200, night ? .1 : .7)}
<path fill="${far}" d="M-500 212Q-300 170-120 200T90 196q90-34 190-4t170-8 450 20v110H-500z"/>
${tree(24, 212, .7, midB, mid)}${tree(44, 214, .52, mid, midB)}
${parts.map(([k, x, y, s]) => art[k] ? `<g transform="translate(${x} ${y - 104 * s}) scale(${s})">${soften(art[k])}</g>` : '').join('')}
<path fill="${mid}" d="M-500 236q250-40 420-14t240-8 190-2 550 20v80H-500z"/>
${tree(-40, 236, 1.100, midB, mid)}${tree(8, 238, .8, midB, far)}${tree(384, 234, .85, midB, far)}${tree(440, 238, 1.200, midB, mid)}
<path class="ground" d="M-500 262q200-34 420-14t260-4 230-4 490 14v60H-500z"/>
<path fill="none" stroke="${night ? '#5f7a63' : '#f3e2b0'}" stroke-width="9" stroke-linecap="round" d="M${Array.from({ length: 25 }, (_, i) => trail(i / 24).map(v => v.toFixed(1)).join(' ')).join('L')}"/>
</svg>`;
}

// Where the painted path runs, in the picture's own 390 x 230 units. The path comes toward us, so things grow as it nears.
const PATH = [[-30.0,216.0],[-24.4,216.2],[-18.7,216.5],[-13.1,216.8],[-7.4,217.1],[-1.8,217.4],[3.8,217.8],[9.5,218.1],[15.1,218.3],[20.8,218.6],[26.4,218.8],[32.0,218.9],[37.7,219.0],[43.3,219.1],[49.0,219.0],[54.6,218.9],[60.3,218.6],[65.9,218.3],[71.5,217.9],[77.2,217.5],[82.8,217.0],[88.4,216.5],[94.0,215.9],[99.7,215.4],[105.3,214.9],[110.9,214.5],[116.5,214.0],[122.2,213.7],[127.8,213.4],[133.5,213.1],[139.1,213.0],[144.7,213.0],[150.4,213.1],[156.0,213.2],[161.7,213.4],[167.3,213.7],[173.0,214.0],[178.6,214.4],[184.2,214.7],[189.9,215.1],[195.5,215.5],[201.1,215.8],[206.8,216.2],[212.4,216.5],[218.0,216.7],[223.7,216.9],[229.3,217.0],[235.0,217.0],[240.6,216.9],[246.3,216.8],[251.9,216.6],[257.6,216.3],[263.2,216.0],[268.8,215.7],[274.5,215.3],[280.1,214.9],[285.7,214.4],[291.3,213.8],[296.9,213.2],[302.5,212.5],[308.1,211.6],[313.7,210.7],[319.2,209.6],[324.7,208.4],[330.2,206.9],[335.6,205.3],[340.9,203.4],[346.0,201.0],[350.0,197.2],[346.4,193.2],[341.2,190.9],[335.9,189.1],[330.4,187.6],[324.9,186.3],[319.4,185.2],[313.8,184.3],[308.2,183.5],[302.6,183.0],[297.0,182.7],[291.3,182.4],[285.7,182.2],[280.1,182.0],[274.4,181.9],[268.8,181.8],[263.1,181.7],[257.5,181.6],[251.8,181.5],[246.2,181.4],[240.5,181.2],[234.9,181.0],[229.3,180.7],[223.6,180.5],[218.0,180.3],[212.3,180.1],[206.7,179.9],[201.0,179.6],[195.4,179.4],[189.8,179.2],[184.1,178.9],[178.5,178.6],[172.9,178.2],[167.2,177.7],[161.6,177.2],[156.0,176.5],[150.4,175.6],[144.9,174.5],[139.4,173.2],[134.0,171.5],[128.9,169.0],[130.8,165.3],[136.1,163.5],[141.6,162.1],[147.1,160.9],[152.7,159.9],[158.3,159.0],[163.9,158.4],[169.5,157.9],[175.1,157.4],[180.7,157.0],[186.4,156.5],[192.0,156.0]];
const PAINTED = { ep: 1 };
export const BAND = { day: '#DCE9EA', night: '#1E2C66' };
const onPath = t => { const i = Math.max(0, Math.min(120, t * 120)), a = PATH[Math.floor(i)], b = PATH[Math.ceil(i)], f = i % 1; return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]; };
const pc = (x, y) => `left:${(x / 3.9).toFixed(2)}%;top:${(y / 2.3).toFixed(2)}%`;
// parts: old drawings for parks not painted yet; marks: 'done' | 'skip' | '' per stop; at: which stop the ducks are at
export function scene({ day = 0, night = false, park = '', parts = [], art = {}, marks = [], at = 0 }) {
  const n = marks.length, painted = PAINTED[park], spot = i => painted ? .235 + .735 * (n > 1 ? i / (n - 1) : .5) : null;
  const pos = i => painted ? onPath(spot(i)) : (([x, y]) => [x, y - 60])(trail(n > 1 ? i / (n - 1) : .5));
  // The family stands two by two right beside the next stop, in the closest open spot that covers no marker.
  const all = marks.map((m, i) => { const [x, y] = pos(i), r = i === at && !m ? 12 : m === 'done' ? 9.5 : 7; return [x - r, y - r, x + r, y + r]; }), [mx, my] = n ? pos(at) : [195, 200];
  let spotAt = null;
  const off = (b, q) => Math.hypot(Math.max(b[0] - q[2], q[0] - b[2], 0), Math.max(b[1] - q[3], q[1] - b[3], 0));
  for (const S of [23, 20, 18, 16]) {
    const w = S * 1.86, h = S * 1.36; let best = 1e9;
    for (let x = mx - 70; x <= mx + 70; x += 2) for (let y = my - 50; y <= my + 40; y += 2) {
      const b = [x - w / 2, y - h / 2, x + w / 2, y + h / 2]; if (b[0] < 3 || b[2] > 387 || b[3] > 224 || b[1] < 118) continue;
      const own = off(b, all[at] || [mx, my, mx, my]), other = Math.min(99, ...all.filter((q, i) => i !== at).map(q => off(b, q)));
      if (own < .5 || other < 1.5 || own > 9 || other < own + 1) continue; // closest to the next stop, touching nothing
      const cost = own + Math.max(0, 8 - other) * .5 + Math.abs(y + h / 2 - my) * .05; if (cost < best) { best = cost; spotAt = { x, y, S, w, h }; }
    }
    if (spotAt) break;
  }
  const q = spotAt || { x: mx, y: my - 26, S: 17, w: 32, h: 23 }, turn = mx < q.x - 2;
  const ducks = n ? [3, 2, 1, 0].map((k, i) => { const back = i < 2, side = i % 2 ? 1 : -1; return `<span class="wk${turn ? ' lf' : ''}" style="${pc(q.x + side * q.S * .43 + (back ? 1.5 : 0), q.y + q.h / 2 - (back ? q.S * .42 : 0))};width:${(q.S / 3.9).toFixed(2)}%;z-index:${back ? 1 : 2}"><img src="art/duck-${k}.webp" alt=""></span>`; }).join('') : '';
  return `<div id="pic" aria-hidden="true"><div class="in">${painted ? `<img class="bgp" src="art/scene-${park}-${night ? 'night' : 'day'}.webp" alt="">` : drawn({ day, night, parts, art, marks: [], at })}${night ? '' : '<i class="tw" style="left:27%;top:30%"></i><i class="tw" style="left:55%;top:47%;animation-delay:.8s"></i><i class="tw" style="left:81%;top:26%;animation-delay:1.5s"></i>'}
${marks.map((m, i) => { const [x, y] = pos(i); return `<i class="mk ${m} ${i === at && !m ? 'at' : ''}" style="${pc(x, y)}">${m === 'done' ? TICK : ''}</i>`; }).join('')}${n ? ducks : ''}</div></div>`;
}
export const TICK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.500l4.500 4.500L19 7.500"/></svg>';

// ---- the trail map ----
// Which painting suits a place, by its name. Alphabetical: this file is public, so it says nothing about anyone's plans.
const LAND = [[/american adventure/i, 'hall'], [/breakfast/i, 'breakfast'], [/canada/i, 'nations'], [/lagoon/i, 'lagoon'], [/lit up$/i, 'front'], [/mexico/i, 'mexico'], [/via napoli|^italy/i, 'italy'], [/world celebration/i, 'globe'], [/world discovery/i, 'discovery'], [/world nature/i, 'nature']];
export const landmark = i => (LAND.filter(([r]) => r.test(i.n)).sort((a, b) => (a[1] === 'front') - (b[1] === 'front'))[0] || [])[1];
const spr = (n, w, css) => `<img class="dc" src="art/t-${n}.webp" alt="" style="width:${w}px;${css}">`;
const star = css => `<i class="tw" style="${css}"></i>`;
// Scenery beside each stop. o is the side the label is on, m the landmark's side.
export function scenery(i, n, right, owlAt) {
  const late = i / Math.max(1, n - 1) > .62, o = right ? 'left' : 'right', m = right ? 'right' : 'left', N = late ? 'n' : '', x = i % 4, owl = i === owlAt;
  // Everything stands in the open patch under the landmark, where the path never runs.
  return [
    x === 0 ? spr(late ? 'treen' : 'tree', 78, `${m}:4px;bottom:-94px`) : x === 1 ? spr(late ? 'treen' : 'blossom', 78, `${m}:6px;bottom:-94px`) : x === 2 ? (late ? spr('lampn', 36, `${m}:18px;bottom:-92px`) : spr('air2', 58, `${m}:16px;bottom:-88px`)) : spr('lamp' + N, 36, `${m}:18px;bottom:-92px`),
    spr('bed' + N, 104, `${m}:4px;bottom:-104px`),
    // floating candles
    i % 2 || late ? spr('candle', 24, `${m}:${owl ? 128 : 112}px;bottom:-74px;animation-delay:${-i * .7}s`).replace('dc', 'dc fl') : '',
    star(`${m}:${92 + i * 37 % 60}px;bottom:-${50 + i * 11 % 34}px;animation-delay:${i * .37 % 2}s`), star(`${m}:${20 + i * 53 % 110}px;top:-14px;animation-delay:${i * .61 % 2}s`),
    owl ? `<button class="owl" data-owl="1" aria-label="A hidden owl" style="${m}:62px;bottom:-97px"><img src="art/t-owl.webp" alt=""></button>` : ''
  ].join('');
}
// Draw the winding path through the real positions of the stops, once the page knows how tall each label is.
export function drawTrail(box) {
  const rows = [...box.querySelectorAll('.st')], W = box.clientWidth, H = box.clientHeight, svg = box.querySelector('#road'); if (!rows.length || !W) return;
  const nodes = rows.map(r => { const l = r.querySelector('.lm'); return [l.offsetLeft + l.offsetWidth / 2, r.offsetTop + l.offsetTop + l.offsetHeight - 9]; });
  rows.forEach((r, i) => { const f = r.querySelector('.flock,.chk'); if (f) f.style.top = nodes[i][1] - r.offsetTop - (f.className === 'chk' ? 14 : 26) + 'px'; });
  const pts = [[W * .56, 30], [W * .3, 38]];
  nodes.forEach(([x, y], i) => {
    const p = i ? nodes[i - 1] : [W - x, 40], edge = x > W / 2 ? W - 17 : 17;
    if (!i) return pts.push([edge, (p[1] + y) / 2 + 24], [x, y]);
    pts.push([p[0] + (x - p[0]) * .45, p[1] + (i ? 27 : 8)], [x + (edge - x) * .82, p[1] + (i ? 58 : 34)], [edge, (p[1] + y) / 2 + 24], [x, y]);
  });
  const c = [];
  for (let i = 0; i < pts.length - 1; i++) { const [a, b, d, e] = [pts[i - 1] || pts[i], pts[i], pts[i + 1], pts[i + 2] || pts[i + 1]]; for (let t = 0; t < 1; t += .05) c.push([0, 1].map(k => .5 * (2 * b[k] + (d[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * d[k] - e[k]) * t * t + (3 * b[k] - a[k] - 3 * d[k] + e[k]) * t ** 3))); }
  const side = s => c.map((q, i) => { const a = c[Math.max(0, i - 1)], b = c[Math.min(c.length - 1, i + 1)], h = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, w = (12.500 + 1.300 * Math.sin(i * 1.7 + s * 2) + Math.sin(i * .63 + s)) * s * Math.sqrt(Math.min(1, (i + .3) / 6)); return `${(q[0] - (b[1] - a[1]) / h * w).toFixed(1)} ${(q[1] + (b[0] - a[0]) / h * w).toFixed(1)}`; });
  const d = 'M' + side(1).join('L') + 'L' + side(-1).reverse().join('L') + 'z';
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`); svg.setAttribute('height', H);
  svg.innerHTML = `<defs><pattern id="sand" width="120" height="120" patternUnits="userSpaceOnUse"><image href="art/sand.webp" width="120" height="120"/></pattern><linearGradient id="dusk" x1="0" y1="0" x2="0" y2="1"><stop offset=".6" stop-color="#4a4f86" stop-opacity="0"/><stop offset=".86" stop-color="#4a4f86" stop-opacity=".48"/></linearGradient></defs><path d="${d}" transform="translate(0 4)" fill="#6d7f55" opacity=".25"/><path d="${d}" fill="url(#sand)" stroke="#b48f56" stroke-opacity=".55" stroke-width="1.300"/><path d="${d}" fill="url(#dusk)"/>`;
}
