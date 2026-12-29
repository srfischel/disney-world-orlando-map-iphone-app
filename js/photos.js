// Photos live in this phone's own database. They're never uploaded.
let db;
const open = () => db ||= new Promise((ok, no) => {
  const r = indexedDB.open('otrip-photos', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('p', { keyPath: 'id' });
  r.onsuccess = () => ok(r.result); r.onerror = () => { db = null; no(r.error); };
});
const run = async (mode, f) => { const d = await open(); return new Promise((ok, no) => { const t = d.transaction('p', mode), q = f(t.objectStore('p')); t.oncomplete = () => ok(q.result); t.onerror = t.onabort = () => no(t.error); }); };
export const all = async () => (await run('readonly', s => s.getAll())).sort((a, b) => a.at - b.at);
export const put = p => run('readwrite', s => s.put(p));
export const del = id => run('readwrite', s => s.delete(id));
export async function shrink(file, max = 1600) {
  const u = URL.createObjectURL(file);
  try {
    const i = new Image(); i.src = u; await i.decode();
    const k = Math.min(1, max / Math.max(i.naturalWidth, i.naturalHeight)), c = document.createElement('canvas');
    c.width = Math.round(i.naturalWidth * k); c.height = Math.round(i.naturalHeight * k);
    c.getContext('2d').drawImage(i, 0, 0, c.width, c.height);
    // Stored as bytes: older iPhones lose Blobs saved in the database.
    const b = await new Promise((ok, no) => c.toBlob(x => x ? ok(x) : no(new Error('photo')), 'image/jpeg', .84));
    return b.arrayBuffer();
  } finally { URL.revokeObjectURL(u); }
}
