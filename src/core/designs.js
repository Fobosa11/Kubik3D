const DB_NAME = 'kubik3d-designs';
const DB_VERSION = 1;
const STORE = 'designs';

function desktopApi() {
  return typeof window !== 'undefined' ? window.kubikDesktop?.designs || null : null;
}

export function designsBackend() {
  return desktopApi() ? 'desktop' : 'browser';
}

function openDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE)) {
        db.createObjectStore(STORE, { keyPath: 'id' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('Не удалось открыть хранилище проектов'));
  });
}

function requestToPromise(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('Ошибка хранилища проектов'));
  });
}

async function withStore(mode, callback) {
  const db = await openDatabase();
  try {
    const tx = db.transaction(STORE, mode);
    const store = tx.objectStore(STORE);
    const result = await callback(store);
    await new Promise((resolve, reject) => {
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error || new Error('Ошибка транзакции проектов'));
      tx.onabort = () => reject(tx.error || new Error('Транзакция проектов отменена'));
    });
    return result;
  } finally {
    db.close();
  }
}

function publicEntry(record) {
  return {
    id: record.id,
    name: record.name || 'Без названия',
    createdAt: record.createdAt || null,
    updatedAt: record.updatedAt || null,
    bytes: Number(record.bytes) || 0,
    triangles: Number(record.triangles) || 0,
    thumbnail: record.thumbnail || null,
  };
}

function makeId() {
  return `d${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}

export async function listDesigns() {
  const api = desktopApi();
  if (api) {
    return api.list();
  }
  const records = await withStore('readonly', (store) => requestToPromise(store.getAll()));
  const designs = records
    .map(publicEntry)
    .sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));
  return { dir: 'Браузерное хранилище (IndexedDB)', designs };
}

export async function saveDesign({
  id = null,
  name = 'Без названия',
  projectText,
  thumbnail = null,
  triangles = 0,
  bytes = 0,
}) {
  const cleanName = String(name || 'Без названия').trim().slice(0, 80) || 'Без названия';
  const api = desktopApi();
  if (api) {
    return api.save({
      id,
      name: cleanName,
      projectText,
      thumbnail,
      triangles,
      bytes,
    });
  }
  const cleanId = id && /^[A-Za-z0-9_-]{1,64}$/.test(id) ? id : makeId();
  const existing = await withStore('readonly', (store) => requestToPromise(store.get(cleanId)));
  const now = new Date().toISOString();
  const record = {
    id: cleanId,
    name: cleanName,
    createdAt: existing?.createdAt || now,
    updatedAt: now,
    projectText,
    thumbnail: thumbnail || existing?.thumbnail || null,
    triangles: Number(triangles) || 0,
    bytes: Number(bytes) || projectText.length,
  };
  await withStore('readwrite', (store) => requestToPromise(store.put(record)));
  return { dir: 'Браузерное хранилище (IndexedDB)', entry: publicEntry(record) };
}

export async function readDesign(id) {
  const api = desktopApi();
  if (api) return api.read(id);
  const record = await withStore('readonly', (store) => requestToPromise(store.get(id)));
  if (!record) throw new Error('Проект не найден в локальном хранилище');
  return { dir: 'Браузерное хранилище (IndexedDB)', projectText: record.projectText, entry: publicEntry(record) };
}

/**
 * Импорт облачного проекта с сохранением серверных дат. Нужен синхронизации:
 * обычный saveDesign всегда ставит updatedAt = сейчас, из-за чего сравнение
 * «кто новее» ломалось бы при каждом скачивании.
 */
export async function importDesignRecord({
  id,
  name = 'Без названия',
  createdAt = null,
  updatedAt = null,
  projectText,
  thumbnail = null,
  triangles = 0,
  bytes = 0,
}) {
  if (desktopApi()) {
    throw new Error('Облачная синхронизация доступна в браузерной версии');
  }
  if (!id || !projectText) throw new Error('Некорректный облачный проект');
  const now = new Date().toISOString();
  const record = {
    id,
    name: String(name || 'Без названия').slice(0, 80),
    createdAt: createdAt || now,
    updatedAt: updatedAt || now,
    projectText,
    thumbnail: thumbnail || null,
    triangles: Number(triangles) || 0,
    bytes: Number(bytes) || projectText.length,
  };
  await withStore('readwrite', (store) => requestToPromise(store.put(record)));
  return { dir: 'Браузерное хранилище (IndexedDB)', entry: publicEntry(record) };
}

export async function deleteDesign(id) {
  const api = desktopApi();
  if (api) return api.remove(id);
  await withStore('readwrite', (store) => requestToPromise(store.delete(id)));
  return { ok: true };
}

export async function openDesignsFolder() {
  const api = desktopApi();
  if (!api) return false;
  return api.openFolder();
}
