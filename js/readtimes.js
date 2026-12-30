// Reads ride times out of a pasted message. It never guesses: anything unclear comes back in `bad`, with a reason.
// Other names people and assistants use for rides. Matched against the ride names in the plan.
const ALIAS = [
  /\b(?:big )?thunder(?: mountain)?(?: railroad)?\b/i, /\bfrozen(?: ever after)?\b(?! sing)/i, /\bguardians(?: of the galaxy)?(?:: cosmic rewind)?\b|\bcosmic rewind\b/i, /\bliving with the land\b/i,
  /\bmission:? ?space\b/i, /\bremy'?s?(?: ratatouille(?: adventure)?)?\b|\bratatouille(?: adventure)?\b/i, /\brise(?: of the resistance)?\b/i, /\brock(?:in)? ?(?:'?n'?|and|&) ?roller ?coaster\b/i,
  /\b(?:millennium falcon:? ?)?smuggler'?s'? run\b|\bmillennium falcon\b/i, /\bslinky(?: dog)?(?: dash)?\b/i, /\bsoarin'?g?(?: around the world)?(?:\b|(?=\W|$))/i, /\bspace mountain\b/i, /\bspaceship earth\b/i, /\bstar tours\b/i,
  /\btest track\b/i, /\b(?:the )?(?:twilight zone )?tower of terror\b/i, /\btron(?: lightcycle(?: ?\/ ?run| run)?)?\b/i
];
const MON = 'jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?';
const M3 = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'], W3 = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const UNSURE = /\b(?:not|no|never|none|isn't|wasn't|can't|couldn't|cannot|didn't|won't|cancel(?:s|led|ed|ling|ing)?|instead|was|were|used|previous(?:ly)?|old|sold|gone|expired|maybe|might|may|could|should|would|try|trying|tried|aim|if|available|about|around|roughly|after|before|between|by|until|from)\b|\?/i;
const pad = n => String(n).padStart(2, '0'), out = m => `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
const tidy = t => t.replace(/[‘’ʼ´`]/g, "'").replace(/[“”]/g, '"').replace(/[‐‑‒–—−]/g, '-').replace(/[\u00a0\u2000-\u200a\u202f]/g, ' ').replace(/[\u200b-\u200f\u2060\ufeff*_]/g, '')
  .replace(/\b([ap])\. ?m\.?(?=\W|$)/gi, '$1m').replace(/\b(jan|feb|mar|apr|jun|jul|aug|sept?|oct|nov|dec|mon|tues?|wed|thur?s?|fri|sat|sun)\./gi, '$1');
const min = (h, m, ap) => (h < 1 || h > 12 || m > 59) ? null : h % 12 * 60 + m + (/p/i.test(ap) ? 720 : 0);

// [start, end] in minutes, or a reason it isn't clear
function range(a, b) {
  const read = t => { const m = /^(\d{1,2})(?::(\d\d))? ?([ap]m)?$/i.exec(t.trim()); return { h: +m[1], m: +(m[2] || 0), ap: m[3] }; }, x = read(a), y = read(b);
  if (x.m > 59 || y.m > 59 || x.h > 23 || y.h > 23) return 'That isn\'t a real time.';
  if (x.h > 12 || y.h > 12) { if (x.ap || y.ap || x.h < 10) return 'That isn\'t a real time.'; const s = x.h * 60 + x.m, e = y.h * 60 + y.m; return e > s && e - s <= 180 ? [s, e] : 'The end doesn\'t fit the start.'; }
  if (!x.ap && !y.ap) return 'It needs AM or PM.';
  const opts = []; for (const p of x.ap ? [x.ap] : ['am', 'pm']) for (const q of y.ap ? [y.ap] : ['am', 'pm']) { const s = min(x.h, x.m, p), e = min(y.h, y.m, q); if (s !== null && e !== null && e > s && e - s <= 180) opts.push([s, e]); }
  return opts.length === 1 ? opts[0] : opts.length ? 'It needs AM or PM.' : 'The end doesn\'t fit the start.';
}
// rides: [{ id, name, date: '2030-05-04' }]
export function readTimes(text, rides) {
  const good = [], bad = [], find = ALIAS.map(re => [re, rides.filter(r => re.test(tidy(r.name)))]).filter(x => x[1].length === 1).map(([re, r]) => [new RegExp(re.source, 'gi'), r[0]]);
  const known = new Set(find.map(f => f[1].id)); for (const r of rides) if (!known.has(r.id)) find.push([new RegExp(tidy(r.name).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi'), r]);
  let day = null; // a heading such as "Tuesday, Jan 5" covers the lines under it
  const miss = (line, why, id) => { if (!bad.some(b => b.line === line && b.why === why)) bad.push({ line, why, id }); };
  const take = (raw, seg) => {
    let s = seg; const dates = [];
    const date = (m, d, y) => { dates.push({ m, d, y }); return ' ~ '; };
    s = s.replace(/\b(20\d\d)-(\d\d)-(\d\d)\b/g, (_, y, m, d) => date(+m, +d, +y))
      .replace(new RegExp(`\\b(${MON}) (\\d{1,2})(?:st|nd|rd|th)?\\b(?!:)(?:,? (20\\d\\d)\\b)?`, 'gi'), (_, m, d, y) => date(M3.indexOf(m.slice(0, 3).toLowerCase()) + 1, +d, y && +y))
      .replace(new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)? (${MON})\\b`, 'gi'), (_, d, m) => date(M3.indexOf(m.slice(0, 3).toLowerCase()) + 1, +d))
      .replace(/(?<![\d:/])(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?(?![\d:/])/g, (_, m, d, y) => date(+m, +d, y && (y.length < 4 ? 2000 + +y : +y)))
      .replace(/\b(?:(?:sun|mon|tues|wednes|thurs|fri|satur)day|(?:Sun|Mon|Tues?|Wed|Thu(?:rs?)?|Fri|Sat)\b)s?/gi, w => /day/i.test(w) || /^[A-Z]/.test(w) ? (dates.push({ w: W3.indexOf(w.slice(0, 3).toLowerCase()) }), ' ~ ') : w);
    // which rides
    const marks = []; let rest = s;
    for (const [re, r] of find) rest = rest.replace(re, (m, ...a) => { marks.push({ at: a.find(x => typeof x === 'number'), r }); return '#'.repeat(m.length); });
    marks.sort((a, b) => a.at - b.at); const ids = [...new Set(marks.map(m => m.r.id))];
    // which times
    const T = '\\d{1,2}(?::\\d\\d)?(?: ?[ap]m)?\\b', times = []; let left = rest.replace(new RegExp(`(?<![\\d:$.])(?:from |between )?(${T}) ?(?:-|to|until|till?|through|and) ?(${T})(?![:\\d])`, 'gi'), (m, a, b, at) => {
      const clock = t => /:|[ap]m/i.test(t); if (!clock(a) && !clock(b)) return m; times.push({ at, v: !clock(a) && /:/.test(b) ? 'It isn\'t clear when it starts.' : range(a, b) }); return '='.repeat(m.length); });
    const lone = /(?<![\d:$.])(?:\d{1,2}:\d\d(?: ?[ap]m)?|\d{1,2} ?[ap]m)\b/i.test(left);
    if (!ids.length && !times.length && !lone) { if (dates.length) day = dates; else if (/\|/.test(seg)) miss(raw, 'I couldn\'t tell which ride.'); return; }
    if (!ids.length) return miss(raw, 'I couldn\'t tell which ride.');
    const one = ids.length === 1 ? ids[0] : undefined;
    if (!times.length && !lone) return /\||:|\d/.test(seg) || ids.length > 1 ? miss(raw, 'There\'s no time in it.', one) : miss(raw, 'There\'s no time in it.', one);
    if (lone && !times.length) return miss(raw, 'It has only one time. I need the start and the end.', one);
    if (lone) return miss(raw, 'It has more times than rides.', one);
    if (UNSURE.test(left.replace(/#+|=+|~/g, ' '))) return miss(raw, 'I\'m not sure this is a booking.', one);
    let pairs = null;
    if (ids.length === 1 && times.length === 1) pairs = [[marks[0].r, times[0]]];
    else if (ids.length === times.length && marks.length === ids.length) { // ride, time, ride, time, in one steady order
      const all = [...marks.map(m => ({ ...m, k: 'r' })), ...times.map(t => ({ ...t, k: 't' }))].sort((a, b) => a.at - b.at);
      if (all.every((x, i) => x.k === all[i % 2].k) && all[0].k === 'r' && all[1].k === 't') pairs = marks.map((m, i) => [m.r, times[i]]);
    }
    if (!pairs) return miss(raw, ids.length > 1 ? 'It names more than one ride.' : 'It has more times than rides.', one);
    for (const [r, t] of pairs) {
      if (typeof t.v === 'string') { miss(raw, t.v, r.id); continue; }
      const [y, m, d] = r.date.split('-').map(Number), wd = new Date(r.date + 'T12:00:00Z').getUTCDay(), use = dates.length ? dates : day || [];
      if (use.some(q => q.w !== undefined ? q.w !== wd : q.m !== m || q.d !== d || (q.y && q.y !== y))) { miss(raw, 'The date doesn\'t match that ride\'s day in our plan.', r.id); continue; }
      good.push({ id: r.id, s: out(t.v[0]), e: out(t.v[1]), line: raw });
    }
  };
  for (const line of String(text).split(/\r?\n/)) {
    const raw = line.trim(); if (!raw) continue;
    const code = [...raw.matchAll(/\b(d\d-\d+)=([01]\d|2[0-3])([0-5]\d)-([01]\d|2[0-3])([0-5]\d)\b/g)]; // messages from older versions
    if (code.length) { for (const c of code) if (rides.some(r => r.id === c[1])) good.push({ id: c[1], s: `${c[2]}:${c[3]}`, e: `${c[4]}:${c[5]}`, line: raw }); continue; }
    const t = tidy(raw).replace(/^\s*(?:[-•·>]|\d{1,2}[.)])\s+/, '').replace(/ +/g, ' ');
    const parts = t.split(/(?<=[a-z0-9)][.!;])\s+(?=[A-Z])|;\s*/).filter(x => x?.trim()); for (const p of parts) take(parts.length > 1 ? p.trim() : raw, p.trim());
  }
  // The same ride twice is fine if both agree.
  const by = {}; for (const g of good) (by[g.id] ||= []).push(g);
  const keep = []; for (const [id, l] of Object.entries(by)) if (l.every(g => g.s === l[0].s && g.e === l[0].e)) keep.push(l[0]); else for (const g of l) miss(g.line, 'That ride is listed twice, with different times.', id);
  return { good: keep, bad };
}
