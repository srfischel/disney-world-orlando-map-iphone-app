// The picture at the top of each day, the four ducks, and the long trail map of the day's stops.
const SOFT = { '#d63d25': '#e0705f', '#0b6b78': '#3f8289', '#231733': '#2c3f4a', '#33244a': '#3a4a5c', '#d9cfe6': '#dde3ee' };
export const soften = s => s.replace(/#[0-9a-f]{6}/g, c => SOFT[c] || c);

export const duck = (n, size = 34) => `<img class="duck" src="art/k-duck-${n}.webp" width="${size}" height="${Math.round(size * .933)}" alt="">`;
// Where the painted path runs, in the picture's own 390 x 230 units. The path comes toward us, so things grow as it nears.
const PATH = [[-30.0,216.0],[-24.4,216.2],[-18.7,216.5],[-13.1,216.8],[-7.4,217.1],[-1.8,217.4],[3.8,217.8],[9.5,218.1],[15.1,218.3],[20.8,218.6],[26.4,218.8],[32.0,218.9],[37.7,219.0],[43.3,219.1],[49.0,219.0],[54.6,218.9],[60.3,218.6],[65.9,218.3],[71.5,217.9],[77.2,217.5],[82.8,217.0],[88.4,216.5],[94.0,215.9],[99.7,215.4],[105.3,214.9],[110.9,214.5],[116.5,214.0],[122.2,213.7],[127.8,213.4],[133.5,213.1],[139.1,213.0],[144.7,213.0],[150.4,213.1],[156.0,213.2],[161.7,213.4],[167.3,213.7],[173.0,214.0],[178.6,214.4],[184.2,214.7],[189.9,215.1],[195.5,215.5],[201.1,215.8],[206.8,216.2],[212.4,216.5],[218.0,216.7],[223.7,216.9],[229.3,217.0],[235.0,217.0],[240.6,216.9],[246.3,216.8],[251.9,216.6],[257.6,216.3],[263.2,216.0],[268.8,215.7],[274.5,215.3],[280.1,214.9],[285.7,214.4],[291.3,213.8],[296.9,213.2],[302.5,212.5],[308.1,211.6],[313.7,210.7],[319.2,209.6],[324.7,208.4],[330.2,206.9],[335.6,205.3],[340.9,203.4],[346.0,201.0],[350.0,197.2],[346.4,193.2],[341.2,190.9],[335.9,189.1],[330.4,187.6],[324.9,186.3],[319.4,185.2],[313.8,184.3],[308.2,183.5],[302.6,183.0],[297.0,182.7],[291.3,182.4],[285.7,182.2],[280.1,182.0],[274.4,181.9],[268.8,181.8],[263.1,181.7],[257.5,181.6],[251.8,181.5],[246.2,181.4],[240.5,181.2],[234.9,181.0],[229.3,180.7],[223.6,180.5],[218.0,180.3],[212.3,180.1],[206.7,179.9],[201.0,179.6],[195.4,179.4],[189.8,179.2],[184.1,178.9],[178.5,178.6],[172.9,178.2],[167.2,177.7],[161.6,177.2],[156.0,176.5],[150.4,175.6],[144.9,174.5],[139.4,173.2],[134.0,171.5],[128.9,169.0],[130.8,165.3],[136.1,163.5],[141.6,162.1],[147.1,160.9],[152.7,159.9],[158.3,159.0],[163.9,158.4],[169.5,157.9],[175.1,157.4],[180.7,157.0],[186.4,156.5],[192.0,156.0]];
export const BAND = { day: '#0B1F2A', night: '#0B1F2A' };
const onPath = t => { const i = Math.max(0, Math.min(120, t * 120)), a = PATH[Math.floor(i)], b = PATH[Math.ceil(i)], f = i % 1; return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]; };
const pc = (x, y) => `left:${(x / 3.9).toFixed(2)}%;top:${(y / 2.3).toFixed(2)}%`;
// park: which painting; marks: 'done' | 'skip' | '' per stop; at: which stop the ducks are at
export function scene({ park = 'hotel' }) {
  return `<div id="pic" aria-hidden="true"><div class="in"><img class="bgp" src="art/p-${park}.webp" alt=""></div></div>`;
}
export const TICK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.500l4.500 4.500L19 7.500"/></svg>';

// ---- the trail map ----
// Which painting suits a place, by its name. Alphabetical: this file is public, so it says nothing about anyone's plans.
const LAND = [[/american adventure/i, 'hall'], [/bags/i, 'bags'], [/breakfast/i, 'breakfast'], [/canada/i, 'nations'], [/celestial/i, 'doorway'], [/coaster/i, 'coaster'], [/dark universe/i, 'mill'], [/diagon alley/i, 'alley'], [/fantasyland/i, 'carousel'], [/frontierland/i, 'canyon'], [/galaxy/i, 'spires'], [/happily ever/i, 'castle'], [/hogsmeade/i, 'snow'], [/hogwarts express/i, 'train'], [/isle of berk/i, 'longship'], [/lagoon/i, 'lagoon'], [/leaky cauldron/i, 'mug'], [/liberty square/i, 'hall'], [/lit up$/i, 'front'], [/main street/i, 'castle'], [/mexico/i, 'mexico'], [/mythos/i, 'stone'], [/nintendo/i, 'cart'], [/old hollywood/i, 'theater'], [/paris/i, 'paris'], [/remy|ratatouille/i, 'paris'], [/rise of the/i, 'spires'], [/sunset boulevard/i, 'boulevard'], [/thunder/i, 'canyon'], [/tomorrowland/i, 'discovery'], [/tower hotel/i, 'spooky'], [/via napoli|^italy/i, 'italy'], [/world celebration/i, 'globe'], [/world discovery/i, 'discovery'], [/world nature/i, 'nature']];
const KINDS = { bench: 'quiet', hotel: 'inn', laptop: 'desk', plane: 'fly', plate: 'supper', pool: 'pool', stage: 'stage' };
const AFTER_DARK = ['alley', 'boulevard', 'canyon', 'carousel', 'cart', 'castle', 'mill', 'mug', 'paris', 'quiet', 'snow', 'train'];
export const landmark = (i, q = 0, late = false) => {
  const n = (i.lm && (i.lm in { train: 1, italy: 1, mexico: 1 } ? i.lm : i.lm.replace(/(alley|boulevard|canyon|carousel|cart|castle|mill|mug|paris|quiet|snow|train)n$/, '$1'))) || (LAND.filter(([r]) => r.test(i.n)).sort((a, b) => (a[1] === 'front') - (b[1] === 'front'))[0] || [])[1] || KINDS[i.ic];
  return n === 'fly' && q % 2 ? 'fly2' : n;
};
const spr = (n, w, css) => `<img class="dc" src="art/t-${n}.webp" alt="" style="width:${w}px;${css}">`;
const star = css => `<i class="tw" style="${css}"></i>`;
// Scenery beside each stop. o is the side the label is on, m the landmark's side.
export function scenery(i, right, owlAt, late, magic) {
  const o = right ? 'left' : 'right', m = right ? 'right' : 'left', N = late ? 'n' : '', x = i % 4, owl = i === owlAt;
  // Everything stands in the open patch under the landmark, where the path never runs.
  return [
    x === 0 ? spr(late ? 'treen' : 'tree', 78, `${m}:4px;bottom:-94px`) : x === 1 ? spr(late ? 'treen' : 'blossom', 78, `${m}:6px;bottom:-94px`) : x === 2 ? (late ? spr('lampn', 36, `${m}:18px;bottom:-92px`) : spr('air2', 58, `${m}:16px;bottom:-88px`)) : spr('lamp' + N, 36, `${m}:18px;bottom:-92px`),
    spr('bed' + N, 104, `${m}:4px;bottom:-104px`),
    magic ? [spr('potion', 62, `${o}:16px;bottom:-68px`), spr('book', 66, `${o}:14px;bottom:-66px`), spr('cauldron', 62, `${o}:16px;bottom:-84px`), spr('broom', 74, `${o}:10px;bottom:-60px`)][x] : '',
    magic && late ? [26, 66, 150].map((p, k) => spr('candle', 22, `${o}:${p}px;top:${-46 - k * 13 % 30}px;animation-delay:${-k * 1.3}s`).replace('dc', 'dc fl')).join('') : '',
    // floating candles
    i % 2 || late || magic ? spr('candle', 24, `${m}:${owl ? 128 : 112}px;bottom:-74px;animation-delay:${-i * .7}s`).replace('dc', 'dc fl') : '',
    star(`${m}:${92 + i * 37 % 60}px;bottom:-${50 + i * 11 % 34}px;animation-delay:${i * .37 % 2}s`), star(`${m}:${20 + i * 53 % 110}px;top:-14px;animation-delay:${i * .61 % 2}s`),
    owl ? `<button class="owl" data-owl="1" aria-label="A hidden owl" style="${m}:62px;bottom:-97px"><img src="art/t-owl.webp" alt=""></button>` : ''
  ].join('');
}
// Draw the winding path through the real positions of the stops, once the page knows how tall each label is.
export function drawTrail(box) {
  // The sky follows the clock: the daytime half ends where the first evening stop begins.
  const dusk = box.querySelector('.st.late'), full = box.clientHeight, cut = dusk ? Math.max(120, dusk.offsetTop - 60) : full, f = cut / full, sky = box.querySelectorAll('.sky i');
  sky[0].style.cssText = `top:0;height:${(cut + 1).toFixed(0)}px;background-size:100% ${(cut / (dusk ? .74 : .5)).toFixed(0)}px;background-position:0 0`;
  sky[1].style.cssText = dusk ? `top:${cut.toFixed(0)}px;bottom:0;background-size:100% ${((full - cut) / .26).toFixed(0)}px;background-position:0 100%` : 'display:none';
  const rows = [...box.querySelectorAll('.st')], W = box.clientWidth, H = box.clientHeight, svg = box.querySelector('#road'); if (!rows.length || !W) return;
  const nodes = rows.map(r => { const l = r.querySelector('.lm'); return [l.offsetLeft + l.offsetWidth / 2, r.offsetTop + l.offsetTop + l.offsetHeight - 9]; });
  rows.forEach((r, i) => { const f = r.querySelector('.flock,.chk'); if (f) f.style.top = nodes[i][1] - r.offsetTop - (f.className === 'chk' ? 14 : 26) + 'px'; });
  // One smooth line: it leaves the foot of each picture straight down and arrives at the top of the next straight down, so every bend is a clean curve.
  const tops = rows.map(r => { const l = r.querySelector('.lm'); return r.offsetTop + l.offsetTop + 12; });
  const f1 = v => v.toFixed(1); let line = '';
  nodes.forEach(([x, y], i) => {
    if (i) { const [px, py] = nodes[i - 1], a = py - 6, b = tops[i], h = Math.max(46, (b - a) * .62); line += `C${f1(px)} ${f1(a + h)} ${f1(x)} ${f1(b - h)} ${f1(x)} ${f1(b)}`; }
    else line = `M${f1(x)} ${f1(tops[0] + 30)}`;
    line += `L${f1(x)} ${f1(y - 6)}`;
  });
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`); svg.setAttribute('height', H);
  svg.innerHTML = `<g fill="none" stroke-linejoin="round" stroke-linecap="round"><path d="${line}" stroke="#A8702F" stroke-width="28"/><path d="${line}" stroke="#DDA850" stroke-width="23"/><path d="${line}" stroke="#FFFAEC" stroke-width="2.600" stroke-dasharray="9 11"/></g>`;
}
