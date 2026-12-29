// The picture at the top of each day: sky, hills, the day's landmarks, and four ducks walking the trail.
const SKY = [['#f8c3b3', '#fbe9d3'], ['#9ed3e6', '#e8f5e6'], ['#a8c5ea', '#f1e8f5'], ['#ffd88c', '#fdf1d3'], ['#f7b699', '#fbe6c9'], ['#b4b7ec', '#eee1f4'], ['#a3dae6', '#fdefce']];
const NIGHT = ['#1b2a50', '#57568c'];
const SOFT = { '#d63d25': '#e0705f', '#0b6b78': '#3f8289', '#231733': '#2c3f4a', '#33244a': '#3a4a5c', '#d9cfe6': '#dde3ee' };
export const soften = s => s.replace(/#[0-9a-f]{6}/g, c => SOFT[c] || c);

const SCARF = ['#8a63b8', '#e08a1e', '#d9567a', '#3f8289'];
export const duck = (n, size = 34) => `<svg class="duck" width="${size}" height="${size}" viewBox="0 0 46 42" aria-hidden="true">${bird(n)}</svg>`;
function bird(n) {
  const [a, b] = n > 1 ? ['#ffffff', '#dfe6ea'] : ['#ffdc7d', '#f3bf4d'];
  return `<path d="M16 34v6h5M23 34v6h5" fill="none" stroke="#e8842c" stroke-width="2.400" stroke-linecap="round" stroke-linejoin="round"/><path fill="${a}" d="M1 16q6 3 11 3 5-1 9 0 1-3 0-6a9 9 0 1117 3q-3 5-2 9 0 11-16 11Q4 35 1 16z"/><path fill="${b}" d="M9 24q8-4 15 1-4 8-10 6-4-2-5-7z"/><path fill="${SCARF[n]}" d="M20 19q8 5 16 1l1 4q-9 5-17 0zM22 23l-5 8 6 1 3-8z"/><path fill="#ee9a3a" d="M37 11q8 1 8 4-4 3-9 1z"/><circle cx="32.500" cy="11.500" r="1.700" fill="#2c3f4a"/><circle cx="29.500" cy="15.500" r="1.900" fill="#f29a8e" opacity=".7"/>`;
}
const cloud = (x, y, s, o) => `<path transform="translate(${x} ${y}) scale(${s})" opacity="${o}" fill="#fff" d="M8 30a10 10 0 010-20 16 16 0 0130-4 13 13 0 0121 5 10 10 0 01-1 19z"/>`;
const tree = (x, y, s, a, b) => `<g transform="translate(${x} ${y}) scale(${s})"><path stroke="#8a664d" stroke-width="4" stroke-linecap="round" d="M0 0v-18"/><path fill="${a}" d="M0-52q17 3 16 20-2 17-16 17t-16-17q-1-17 16-20z"/><path fill="${b}" d="M0-52q17 3 16 20-2 17-16 17 11-12 0-37z"/></g>`;
const flower = (x, y, c) => `<path stroke="#7fae78" stroke-width="1.500" d="M${x} ${y}v7"/><circle cx="${x}" cy="${y}" r="2.600" fill="${c}"/><circle cx="${x}" cy="${y}" r="1" fill="#fff"/>`;

// Where the trail runs, from 0 to 1.
const trail = t => [48 + 294 * t, 262 + 8 * Math.sin(t * Math.PI * 2.2)];

// parts: [drawing, x, ground, scale]; marks: 'done' | 'skip' | '' per stop; at: which stop the ducks are at
export function scene({ day = 0, night = false, parts = [], art = {}, marks = [], at = 0 }) {
  const sky = night ? NIGHT : SKY[day], far = night ? '#34586a' : '#b9dab0', mid = night ? '#28494f' : '#93c48d', midB = night ? '#1f3d43' : '#7db37b';
  const n = marks.length, pos = i => trail(n > 1 ? i / (n - 1) : .5), [dx, dy] = pos(Math.min(at, Math.max(0, n - 1)));
  const lead = Math.max(96, Math.min(330, dx));
  const orb = night
    ? '<circle cx="96" cy="172" r="21" fill="#fff3c9"/><circle cx="90" cy="167" r="3" fill="#ecdca6"/><circle cx="104" cy="163" r="2" fill="#ecdca6"/><path d="M89 174q3 3 6 0M99 174q3 3 6 0M95 181q3 2 5 0" fill="none" stroke="#8c7a50" stroke-width="1.500" stroke-linecap="round"/>'
    : '<circle cx="96" cy="176" r="33" fill="#fff6d2" opacity=".6"/><circle cx="96" cy="176" r="23" fill="#ffd66b"/><path d="M87 174q3 3 6 0M99 174q3 3 6 0M93 181q3 3 6 0" fill="none" stroke="#9a6a1d" stroke-width="1.700" stroke-linecap="round"/><circle cx="84" cy="180" r="3" fill="#f7a08c" opacity=".7"/><circle cx="108" cy="180" r="3" fill="#f7a08c" opacity=".7"/>';
  const stars = night ? [[152, 152], [176, 176], [204, 146], [228, 168], [252, 142], [372, 160], [14, 172], [40, 150], [130, 144], [-60, 80], [-120, 140], [450, 70], [500, 130]].map(([x, y], i) => `<circle cx="${x}" cy="${y}" r="${1 + i % 3 * .5}" fill="#fff" opacity=".85"/>`).join('') : '';
  return { sky, svg: `<svg id="pic" viewBox="0 0 390 290" width="390" height="290" aria-hidden="true">${stars}${orb}
${cloud(146, 141, .62, night ? .12 : .85)}${cloud(-70, 150, 1, night ? .1 : .7)}${cloud(400, 120, 1.200, night ? .1 : .7)}
<path fill="${far}" d="M-500 212Q-300 170-120 200T90 196q90-34 190-4t170-8 450 20v110H-500z"/>
${tree(24, 212, .7, midB, mid)}${tree(44, 214, .52, mid, midB)}
${parts.map(([k, x, y, s]) => art[k] ? `<g transform="translate(${x} ${y - 104 * s}) scale(${s})">${soften(art[k])}</g>` : '').join('')}
<path fill="${mid}" d="M-500 236q250-40 420-14t240-8 190-2 550 20v80H-500z"/>
${tree(-40, 236, 1.100, midB, mid)}${tree(8, 238, .8, midB, far)}${tree(384, 234, .85, midB, far)}${tree(440, 238, 1.200, midB, mid)}
<path class="ground" d="M-500 262q200-34 420-14t260-4 230-4 490 14v60H-500z"/>
<path fill="none" stroke="${night ? '#5f7a63' : '#f3e2b0'}" stroke-width="9" stroke-linecap="round" d="M${Array.from({ length: 25 }, (_, i) => trail(i / 24).map(v => v.toFixed(1)).join(' ')).join('L')}"/>
${marks.map((m, i) => { const [x, y] = pos(i); return m === 'done' ? `<circle cx="${x}" cy="${y}" r="6" fill="#1f5c4d"/><path d="M${x - 2.600} ${y}l2 2 3.400-4" fill="none" stroke="#fff" stroke-width="1.700" stroke-linecap="round" stroke-linejoin="round"/>` : `<circle cx="${x}" cy="${y}" r="${i === at ? 6 : 4}" fill="${m === 'skip' ? '#b9c4b4' : '#fff'}" stroke="${i === at ? '#c2415c' : '#a08a55'}" stroke-width="${i === at ? 3 : 1.500}"/>`; }).join('')}
${flower(20, 254, '#e58aa0')}${flower(372, 250, '#f0b545')}${flower(30, 270, '#b79be0')}${flower(362, 268, '#e58aa0')}
<g class="walk">${[3, 2, 1, 0].map((k, i) => { const s = k > 1 ? .72 : .58; return `<g transform="translate(${lead - 88 + i * 24} ${dy - 6 - 41 * s}) scale(${s})">${bird(k)}</g>`; }).join('')}</g></svg>` };
}
