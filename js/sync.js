// Family sync. Each shared value is one small document; the newest one wins, on the phones and on the server.
import config from './config.js';
import { S, merge, onPush } from './core.js';
export const sync = { state: config ? 'connecting' : 'off', err: '' };
export async function startSync(room, changed) {
  const cfg = window.__fb || config;
  if (!cfg) return;
  const F = await import('../vendor/firebase.js');
  const app = F.initializeApp(cfg);
  let db;
  try { db = F.initializeFirestore(app, { localCache: F.persistentLocalCache({ tabManager: F.persistentMultipleTabManager() }) }); }
  catch { db = F.getFirestore(app); }
  if (cfg.emulator) F.connectFirestoreEmulator(db, '127.0.0.1', cfg.emulator);
  const col = F.collection(db, 'trips', room, 'kv');
  const send = (k, e) => F.setDoc(F.doc(col, k), e).catch(() => { /* a newer value is already there */ });
  onPush(send);
  let first = true;
  const listen = () => F.onSnapshot(col, { includeMetadataChanges: true }, q => {
    sync.state = q.metadata.fromCache ? 'offline' : 'on'; sync.err = '';
    const seen = {};
    q.forEach(d => { seen[d.id] = d.data(); });
    merge(Object.entries(seen));
    if (first && !q.metadata.fromCache) {
      first = false; // anything this phone recorded before connecting
      for (const [k, e] of Object.entries(S.sh)) if (e.at > (seen[k]?.at || 0)) send(k, e);
    }
    changed();
  }, e => { sync.state = 'error'; sync.err = e.code || ''; changed(); setTimeout(listen, 30000); });
  listen();
}
