// =============================================================================
// sync.js - Sincronizacion OPCIONAL con la nube. Con provider 'none' (valor de
// fabrica en config.js) este modulo no hace nada y la app trabaja 100% local.
//
// Proveedores:
//   'servidor' : un servicio propio (no incluido en la plantilla),
//                con dos rutas: GET y POST /api/docs. Es el que deja los datos
//                en un servidor propio.
//   'supabase' : tabla lafitness_docs por REST (ver README).
//   'firebase' : Firestore, coleccion artifacts/{appId}/users/{syncId}/docs.
//
// Regla de mezcla: gana el cambio mas nuevo de cada registro (por fecha de
// modificacion); los borrados viajan como registro "deleted" para que no
// resuciten en otro dispositivo.
// =============================================================================
import { Store, COLLECTIONS } from './storage.js';

const CONFIG = (typeof window !== 'undefined' && window.LAFITNESS_CONFIG) || {};
const CLOUD = CONFIG.cloud || { provider: 'none' };
const PUSH_DELAY_MS = 1500;

let backend = null;
let pushTimer = null;
let syncing = false;
let hooks = { onStatus: () => {}, onRemoteChange: () => {} };

// ------------------------------------------------------------- proveedores
function servidorBackend(cfg, syncId) {
  // Sin url configurada se usa el mismo sitio desde el que se abrio la app.
  const base = String(cfg.url || new URL('.', window.location.href).href).replace(/\/+$/, '');
  const endpoint = cfg.endpoint || `${base}/api/docs`;
  const headers = { 'Content-Type': 'application/json', ...(cfg.headers || {}) };
  if (cfg.token) headers.Authorization = 'Bearer ' + cfg.token;
  return {
    name: 'servidor',
    async pullAll() {
      const resp = await fetch(`${endpoint}?sync_id=${encodeURIComponent(syncId)}`, { headers, cache: 'no-store' });
      if (!resp.ok) throw new Error('Servidor respondió ' + resp.status);
      return (await resp.json()).rows || [];
    },
    async pushMany(rows) {
      const resp = await fetch(endpoint, { method: 'POST', headers, body: JSON.stringify({ sync_id: syncId, rows }) });
      if (!resp.ok) throw new Error('Servidor respondió ' + resp.status);
    }
  };
}

function supabaseBackend(cfg, syncId) {
  const base = String(cfg.url || '').replace(/\/+$/, '');
  if (!base || !cfg.anonKey) throw new Error('Faltan cloud.supabase.url o anonKey en config.js');
  const headers = { apikey: cfg.anonKey, Authorization: 'Bearer ' + cfg.anonKey, 'Content-Type': 'application/json' };
  const table = `${base}/rest/v1/lafitness_docs`;
  return {
    name: 'supabase',
    async pullAll() {
      const resp = await fetch(`${table}?sync_id=eq.${encodeURIComponent(syncId)}&select=collection,id,data,deleted,updated_at`, { headers, cache: 'no-store' });
      if (!resp.ok) throw new Error('Supabase respondió ' + resp.status);
      return (await resp.json()).map((r) => ({ collection: r.collection, id: r.id, data: r.data, deleted: !!r.deleted, updatedAt: Number(r.updated_at) || 0 }));
    },
    async pushMany(rows) {
      const body = rows.map((r) => ({ sync_id: syncId, collection: r.collection, id: r.id, data: r.data, deleted: r.deleted, updated_at: r.updatedAt }));
      const resp = await fetch(`${table}?on_conflict=sync_id,collection,id`, {
        method: 'POST',
        headers: { ...headers, Prefer: 'resolution=merge-duplicates,return=minimal' },
        body: JSON.stringify(body)
      });
      if (!resp.ok) throw new Error('Supabase respondió ' + resp.status);
    }
  };
}

async function firebaseBackend(cfg, syncId, appId) {
  if (!cfg.apiKey || !cfg.projectId) throw new Error('Faltan cloud.firebase.apiKey o projectId en config.js');
  const v = '11.6.1';
  const [{ initializeApp }, authMod, fs] = await Promise.all([
    import(`https://www.gstatic.com/firebasejs/${v}/firebase-app.js`),
    import(`https://www.gstatic.com/firebasejs/${v}/firebase-auth.js`),
    import(`https://www.gstatic.com/firebasejs/${v}/firebase-firestore.js`)
  ]);
  const { anonymousAuth, ...firebaseConfig } = cfg;
  const app = initializeApp(firebaseConfig);
  if (anonymousAuth !== false) await authMod.signInAnonymously(authMod.getAuth(app));
  const fdb = fs.getFirestore(app);
  const docsCol = fs.collection(fdb, 'artifacts', appId, 'users', syncId, 'docs');
  const docKey = (r) => `${r.collection}__${r.id}`.replace(/\//g, '_');
  return {
    name: 'firebase',
    async pullAll() {
      const snap = await fs.getDocs(docsCol);
      const rows = [];
      snap.forEach((d) => rows.push(d.data()));
      return rows;
    },
    async pushMany(rows) {
      for (const r of rows) {
        await fs.setDoc(fs.doc(docsCol, docKey(r)), r);
      }
    }
  };
}

// ------------------------------------------------------------------ mezcla
function localRows() {
  const view = Store.syncView();
  const rows = new Map();
  COLLECTIONS.forEach((col) => {
    view.collections[col].forEach((d) => {
      const key = `${col}/${d.id}`;
      rows.set(key, { collection: col, id: d.id, data: d, deleted: false, updatedAt: view.stamps[key] || 1 });
    });
  });
  Object.keys(view.settings).forEach((k) => {
    const key = `settings/${k}`;
    if (view.stamps[key]) rows.set(key, { collection: 'settings', id: k, data: view.settings[k], deleted: false, updatedAt: view.stamps[key] });
  });
  Object.keys(view.tombstones).forEach((key) => {
    const cut = key.indexOf('/');
    rows.set(key, { collection: key.slice(0, cut), id: key.slice(cut + 1), data: null, deleted: true, updatedAt: view.tombstones[key] });
  });
  return rows;
}

async function fullSync() {
  if (!backend || syncing) return;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) { hooks.onStatus('Local'); return; }
  syncing = true;
  try {
    const remoteList = await backend.pullAll();
    const remote = new Map(remoteList.map((r) => [`${r.collection}/${r.id}`, r]));
    const local = localRows();

    const toApply = [];
    remote.forEach((r, key) => {
      const mine = local.get(key);
      if (!mine || Number(r.updatedAt) > Number(mine.updatedAt)) toApply.push(r);
    });
    const toPush = [];
    local.forEach((mine, key) => {
      const r = remote.get(key);
      if (!r || Number(mine.updatedAt) > Number(r.updatedAt)) toPush.push(mine);
    });

    if (toApply.length > 0) {
      const changed = await Store.applyRemote(toApply);
      if (changed > 0) hooks.onRemoteChange(changed);
    }
    if (toPush.length > 0) await backend.pushMany(toPush);
    hooks.onStatus('Cloud');
  } catch (err) {
    console.warn('Sincronización pendiente:', err);
    hooks.onStatus('Local');
  } finally {
    syncing = false;
  }
}

function scheduleSync() {
  clearTimeout(pushTimer);
  pushTimer = setTimeout(fullSync, PUSH_DELAY_MS);
}

// --------------------------------------------------------------------- API
export const CloudSync = {
  get provider() { return backend ? backend.name : 'none'; },

  isConfigured() {
    return !!CLOUD.provider && CLOUD.provider !== 'none';
  },

  // Nunca lanza: si la nube no esta configurada o falla, la app sigue local.
  async start({ onStatus, onRemoteChange } = {}) {
    hooks = { onStatus: onStatus || (() => {}), onRemoteChange: onRemoteChange || (() => {}) };
    if (!this.isConfigured()) { hooks.onStatus('Local'); return false; }
    const syncId = CLOUD.syncId || 'ride84';
    try {
      if (CLOUD.provider === 'servidor') backend = servidorBackend(CLOUD.servidor || {}, syncId);
      else if (CLOUD.provider === 'supabase') backend = supabaseBackend(CLOUD.supabase || {}, syncId);
      else if (CLOUD.provider === 'firebase') backend = await firebaseBackend(CLOUD.firebase || {}, syncId, CONFIG.appId || 'ride84-coach');
      else throw new Error('Proveedor de nube desconocido: ' + CLOUD.provider);
    } catch (err) {
      console.warn('Nube no disponible, sigue en modo local:', err);
      backend = null;
      hooks.onStatus('Local');
      return false;
    }
    Store.onChange(scheduleSync);
    window.addEventListener('online', scheduleSync);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) scheduleSync(); });
    await fullSync();
    return true;
  },

  syncNow: fullSync
};
