// =============================================================================
// storage.js - Persistencia local autonoma (reemplaza al Firebase del entorno
// de Gemini). Funciona 100% sin red:
//   - localStorage : copia principal, se escribe en cada cambio.
//   - IndexedDB    : respaldo automatico de cada cambio + una foto por dia
//                    (ultimos 7 dias) para poder volver atras.
// Al abrir se toma la copia mas nueva de las dos; si una se pierde, la otra
// la repone sola.
// =============================================================================

const LS_KEY = 'lafitness.db.v1';
const LS_DRAFT_KEY = 'lafitness.draft.v1';
const IDB_NAME = 'lafitness';
const IDB_STORE = 'kv';
const SCHEMA = 1;
const SNAPSHOT_DAYS = 7;

export const COLLECTIONS = [
  'exercises',
  'sessions',
  'cardio_activities',
  'biometrics',
  'body_measurements',
  'medical_labs',
  'food_log',          // comidas
  'planned_events',    // plan: eventos con fecha
  'garmin_daily',      // resumen diario de salud de Garmin
  'health_files',      // archivos de salud subidos (examenes, informes)
  'coach_notes',       // la nota de cada dia del coach
  'coach_chat'         // preguntas al coach y sus respuestas
];

let db = null;
let idbChain = Promise.resolve();
const listeners = new Set();
const info = { source: 'nuevo', localStorageOk: true, indexedDbOk: true, persisted: null };

const clone = (obj) => JSON.parse(JSON.stringify(obj));

// Los ids se usan dentro de atributos onclick: solo letras, numeros y _ . : -
const SAFE_ID = /^[A-Za-z0-9_.:-]{1,80}$/;
const isSafeId = (id) => typeof id === 'string' && SAFE_ID.test(id);

function emptyDb(appId) {
  const collections = {};
  COLLECTIONS.forEach((c) => { collections[c] = []; });
  return {
    schema: SCHEMA,
    appId: appId || 'ride84-coach',
    seeded: false,
    updatedAt: 0,
    collections,
    settings: {},
    stamps: {},      // 'coleccion/id' -> ms del ultimo cambio (lo usa la nube)
    tombstones: {}   // 'coleccion/id' -> ms en que se borro
  };
}

function normalizeDb(obj) {
  if (!obj || typeof obj !== 'object' || !obj.collections || typeof obj.collections !== 'object') return null;
  const base = emptyDb(obj.appId);
  COLLECTIONS.forEach((c) => {
    const list = obj.collections[c];
    base.collections[c] = Array.isArray(list) ? list.filter((d) => d && typeof d === 'object' && isSafeId(d.id)) : [];
  });
  base.seeded = obj.seeded !== false;
  base.updatedAt = Number(obj.updatedAt) || 0;
  base.settings = (obj.settings && typeof obj.settings === 'object') ? obj.settings : {};
  base.stamps = (obj.stamps && typeof obj.stamps === 'object') ? obj.stamps : {};
  base.tombstones = (obj.tombstones && typeof obj.tombstones === 'object') ? obj.tombstones : {};
  return base;
}

// ----------------------------------------------------------------- IndexedDB
function idbOpen() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') { reject(new Error('IndexedDB no disponible')); return; }
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => { req.result.createObjectStore(IDB_STORE); };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(new Error('IndexedDB bloqueada'));
  });
}

async function idbRun(mode, fn) {
  const conn = await idbOpen();
  try {
    return await new Promise((resolve, reject) => {
      const tx = conn.transaction(IDB_STORE, mode);
      const req = fn(tx.objectStore(IDB_STORE));
      tx.oncomplete = () => resolve(req ? req.result : undefined);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    conn.close();
  }
}

const idbGet = (key) => idbRun('readonly', (s) => s.get(key));
const idbSet = (key, value) => idbRun('readwrite', (s) => s.put(value, key));
const idbDel = (key) => idbRun('readwrite', (s) => s.delete(key));
const idbKeys = () => idbRun('readonly', (s) => s.getAllKeys());

function isoDay(ms) {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

async function writeIdb(snapshot) {
  await idbSet('db', snapshot);
  await idbSet('auto-' + isoDay(snapshot.updatedAt), snapshot);
  const keys = (await idbKeys()).filter((k) => typeof k === 'string' && k.startsWith('auto-')).sort();
  for (const old of keys.slice(0, Math.max(0, keys.length - SNAPSHOT_DAYS))) {
    await idbDel(old);
  }
}

function persist() {
  db.updatedAt = Date.now();
  try {
    localStorage.setItem(LS_KEY, JSON.stringify(db));
    info.localStorageOk = true;
  } catch (err) {
    info.localStorageOk = false;
    console.warn('localStorage no pudo guardar:', err);
  }
  const snapshot = clone(db);
  idbChain = idbChain
    .then(() => writeIdb(snapshot))
    .then(() => { info.indexedDbOk = true; })
    .catch((err) => { info.indexedDbOk = false; console.warn('IndexedDB no pudo guardar:', err); });
  return idbChain;
}

function notify(change) {
  listeners.forEach((fn) => {
    try { fn(change); } catch (err) { console.warn('listener de Store:', err); }
  });
}

function upsert(col, doc) {
  const list = db.collections[col];
  const idx = list.findIndex((d) => d.id === doc.id);
  if (idx >= 0) list[idx] = doc; else list.push(doc);
}

function assertCollection(col) {
  if (!COLLECTIONS.includes(col)) throw new Error('Coleccion desconocida: ' + col);
}

// ------------------------------------------------------------------ API
export const Store = {
  info,

  // Carga la base; si no existe en ningun lado, la crea con seedFn(dbVacia).
  async init({ appId, seed } = {}) {
    let fromLs = null;
    let fromIdb = null;
    try { fromLs = normalizeDb(JSON.parse(localStorage.getItem(LS_KEY) || 'null')); } catch (err) { fromLs = null; }
    try { fromIdb = normalizeDb(await idbGet('db')); } catch (err) { fromIdb = null; info.indexedDbOk = false; }

    if (fromLs && fromIdb) {
      db = fromIdb.updatedAt > fromLs.updatedAt ? fromIdb : fromLs;
      info.source = db === fromIdb ? 'IndexedDB' : 'localStorage';
    } else if (fromLs || fromIdb) {
      db = fromLs || fromIdb;
      info.source = fromLs ? 'localStorage' : 'IndexedDB (recuperado)';
    } else {
      db = emptyDb(appId);
      if (typeof seed === 'function') seed(db);
      db.seeded = true;
      info.source = 'nuevo';
      await persist();
    }

    // Si una de las dos copias faltaba o estaba atrasada, se repone.
    if (!fromLs || !fromIdb || fromLs.updatedAt !== fromIdb.updatedAt) {
      try { localStorage.setItem(LS_KEY, JSON.stringify(db)); } catch (err) { info.localStorageOk = false; }
      const snapshot = clone(db);
      idbChain = idbChain.then(() => writeIdb(snapshot)).catch(() => { info.indexedDbOk = false; });
    }

    // Pedir al navegador que no borre estos datos por falta de espacio.
    try {
      if (navigator.storage && navigator.storage.persist) {
        info.persisted = await navigator.storage.persist();
      }
    } catch (err) { info.persisted = null; }

    return info;
  },

  all(col) {
    assertCollection(col);
    return clone(db.collections[col]);
  },

  count(col) {
    assertCollection(col);
    return db.collections[col].length;
  },

  getSetting(key) {
    const val = db.settings[key];
    return val === undefined ? null : clone(val);
  },

  async put(col, doc) {
    assertCollection(col);
    if (!doc || !isSafeId(doc.id)) throw new Error('El registro necesita un id valido');
    upsert(col, clone(doc));
    const key = `${col}/${doc.id}`;
    db.stamps[key] = Date.now();
    delete db.tombstones[key];
    await persist();
    notify({ type: 'put', col, id: doc.id });
  },

  async remove(col, id) {
    assertCollection(col);
    db.collections[col] = db.collections[col].filter((d) => d.id !== id);
    const key = `${col}/${id}`;
    delete db.stamps[key];
    db.tombstones[key] = Date.now();
    await persist();
    notify({ type: 'remove', col, id });
  },

  async setSetting(key, value) {
    db.settings[key] = clone(value);
    db.stamps[`settings/${key}`] = Date.now();
    await persist();
    notify({ type: 'put', col: 'settings', id: key });
  },

  // Guarda un dato propio de este dispositivo: no se manda a la nube.
  async setLocalSetting(key, value) {
    db.settings[key] = clone(value);
    await persist();
  },

  onChange(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  },

  // ---------------------------------------------------------- Backup JSON
  exportBackup() {
    return {
      app: 'Ride84 Coach',
      formato: 'lafitness-backup',
      schema: SCHEMA,
      exportedAt: new Date().toISOString(),
      data: clone(db)
    };
  },

  // Devuelve un resumen si el archivo sirve, o lanza un Error explicando por que no.
  inspectBackup(obj) {
    if (!obj || typeof obj !== 'object') throw new Error('El archivo no es un backup de la bitácora.');
    const data = normalizeDb(obj.formato === 'lafitness-backup' ? obj.data : obj);
    if (!data) throw new Error('El archivo no tiene el formato de backup de la bitácora.');
    const counts = {};
    COLLECTIONS.forEach((c) => { counts[c] = data.collections[c].length; });
    return { exportedAt: obj.exportedAt || null, counts, data };
  },

  async importBackup(obj) {
    const { data } = this.inspectBackup(obj);
    const previous = clone(db);
    try { await idbSet('antes-de-importar', previous); } catch (err) { /* sin IndexedDB no hay copia previa */ }
    db = data;
    db.seeded = true;
    const now = Date.now();
    COLLECTIONS.forEach((c) => {
      db.collections[c].forEach((d) => { db.stamps[`${c}/${d.id}`] = now; });
    });
    await persist();
    notify({ type: 'import' });
  },

  // --------------------------------------------- Uso de la nube (sync.js)
  syncView() {
    return { collections: db.collections, settings: db.settings, stamps: db.stamps, tombstones: db.tombstones };
  },

  // Aplica un cambio que vino de la nube, sin volver a avisar a la nube.
  async applyRemote(rows) {
    let changed = 0;
    for (const row of rows) {
      const key = `${row.collection}/${row.id}`;
      if (row.collection === 'settings') {
        if (row.deleted) delete db.settings[row.id]; else db.settings[row.id] = row.data;
        db.stamps[key] = row.updatedAt;
        changed++;
        continue;
      }
      if (!COLLECTIONS.includes(row.collection)) continue;
      if (row.deleted) {
        db.collections[row.collection] = db.collections[row.collection].filter((d) => d.id !== row.id);
        delete db.stamps[key];
        db.tombstones[key] = row.updatedAt;
      } else if (row.data && isSafeId(row.data.id)) {
        upsert(row.collection, row.data);
        db.stamps[key] = row.updatedAt;
        delete db.tombstones[key];
      }
      changed++;
    }
    if (changed > 0) await persist();
    return changed;
  },

  // ------------------------------------ Borrador del entrenamiento en curso
  saveDraft(draft) {
    try { localStorage.setItem(LS_DRAFT_KEY, JSON.stringify(draft)); } catch (err) { /* sin espacio: se pierde solo el borrador */ }
  },

  loadDraft() {
    try { return JSON.parse(localStorage.getItem(LS_DRAFT_KEY) || 'null'); } catch (err) { return null; }
  },

  clearDraft() {
    try { localStorage.removeItem(LS_DRAFT_KEY); } catch (err) { /* nada */ }
  }
};
