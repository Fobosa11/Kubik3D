import {
  deleteDesign as deleteDesignRecord,
  designsBackend,
  importDesignRecord,
  listDesigns,
  readDesign,
} from './designs.js';

const GIS_URL = 'https://accounts.google.com/gsi/client';
const DRIVE = 'https://www.googleapis.com/drive/v3';
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3';
const SCOPE = 'openid email profile https://www.googleapis.com/auth/drive.file';
const CLIENT_KEY = 'kubik3d.google.clientId';
const SESSION_KEY = 'kubik3d.google.session';
const LAST_SYNC_KEY = 'kubik3d.google.lastSync';
const FOLDER_NAME = 'Kubik3D';
const FOLDER_MIME = 'application/vnd.google-apps.folder';
// Публичный OAuth Client ID можно зашить здесь после настройки Google Cloud —
// тогда на новых устройствах не придётся вводить его вручную.
const DEFAULT_CLIENT_ID = '602851838971-3sbsoc86taef1gd70gaagb8jfp0qto0u.apps.googleusercontent.com';

let gisPromise = null;
let folderId = null;
let session = null;
let profile = null;

function storageGet(storage, key) {
  try {
    return storage.getItem(key);
  } catch {
    return null;
  }
}

function storageSet(storage, key, value) {
  try {
    if (value === null) storage.removeItem(key);
    else storage.setItem(key, value);
  } catch {
    /* приватный режим может запрещать storage */
  }
}

function readSession() {
  if (session) return session;
  const raw = storageGet(sessionStorage, SESSION_KEY);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    if (!parsed?.accessToken || Number(parsed.expiresAt) <= Date.now() + 5000) {
      storageSet(sessionStorage, SESSION_KEY, null);
      profile = null;
      return null;
    }
    session = parsed;
    profile = parsed.profile || null;
    return session;
  } catch {
    storageSet(sessionStorage, SESSION_KEY, null);
    return null;
  }
}

function saveSession(value) {
  session = value;
  storageSet(sessionStorage, SESSION_KEY, value ? JSON.stringify(value) : null);
}

export function isGoogleSupported() {
  return typeof window !== 'undefined'
    && /^https?:$/.test(window.location.protocol)
    && typeof window.fetch === 'function';
}

export function getGoogleClientId() {
  return (DEFAULT_CLIENT_ID || storageGet(localStorage, CLIENT_KEY) || '').trim();
}

export function setGoogleClientId(value) {
  const clientId = String(value || '').trim();
  storageSet(localStorage, CLIENT_KEY, clientId || null);
  saveSession(null);
  profile = null;
  folderId = null;
}

export function restoreGoogleSession() {
  if (!isGoogleSupported()) return getGoogleState();
  readSession();
  return getGoogleState();
}

export function getGoogleState() {
  const active = readSession();
  return {
    supported: isGoogleSupported(),
    clientId: getGoogleClientId(),
    signedIn: Boolean(active),
    profile: profile || active?.profile || null,
    lastSync: storageGet(localStorage, LAST_SYNC_KEY) || null,
  };
}

export function preloadGoogleIdentity() {
  if (!isGoogleSupported() || !getGoogleClientId()) return;
  loadGis().catch(() => {
    /* сеть может быть недоступна — вход предложит повторить */
  });
}

export async function signInGoogle() {  if (!isGoogleSupported()) {
    throw new Error('Вход через Google доступен только в веб-версии по https');
  }
  const clientId = getGoogleClientId();
  if (!clientId) throw new Error('Сначала укажите OAuth Client ID в настройках Google');
  await loadGis();
  const result = await new Promise((resolve, reject) => {
    try {
      const client = google.accounts.oauth2.initTokenClient({
        client_id: clientId,
        scope: SCOPE,
        callback: (response) => {
          if (response?.error) {
            reject(new Error(response.error_description || response.error));
            return;
          }
          if (!response?.access_token) {
            reject(new Error('Google не вернул токен доступа'));
            return;
          }
          resolve(response);
        },
        error_callback: (error) => {
          reject(new Error(error?.message || error?.type || 'Ошибка входа через Google'));
        },
      });
      client.requestAccessToken({ prompt: 'consent', include_granted_scopes: true });
    } catch (error) {
      reject(error);
    }
  });
  const value = {
    accessToken: result.access_token,
    expiresAt: Date.now() + Math.max(60, Number(result.expires_in) || 3600) * 1000,
    scope: result.scope || SCOPE,
    profile: null,
  };
  saveSession(value);
  profile = await fetchProfile(value.accessToken).catch(() => null);
  value.profile = profile;
  saveSession(value);
  folderId = null;
  return getGoogleState();
}

export async function signOutGoogle() {
  const active = readSession();
  if (active?.accessToken) {
    try {
      await fetch(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(active.accessToken)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      });
    } catch {
      /* ignore */
    }
  }
  saveSession(null);
  profile = null;
  folderId = null;
  return getGoogleState();
}

async function loadGis() {
  if (window.google?.accounts?.oauth2) return window.google;
  if (!gisPromise) {
    gisPromise = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = GIS_URL;
      script.async = true;
      script.defer = true;
      script.onload = () => {
        if (window.google?.accounts?.oauth2) resolve(window.google);
        else reject(new Error('Google Identity Services не инициализировался'));
      };
      script.onerror = () => reject(new Error('Не удалось загрузить Google Identity Services. Проверьте интернет.'));
      document.head.appendChild(script);
    }).catch((error) => {
      gisPromise = null;
      throw error;
    });
  }
  return gisPromise;
}

async function fetchProfile(accessToken) {
  const response = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!response.ok) throw new Error('Не удалось получить профиль Google');
  return response.json();
}

async function requestSilentToken() {
  const clientId = getGoogleClientId();
  if (!clientId) throw new Error('Google не настроен');
  await loadGis();
  const result = await new Promise((resolve, reject) => {
    try {
      const client = google.accounts.oauth2.initTokenClient({
        client_id: clientId,
        scope: SCOPE,
        callback: (response) => {
          if (response?.error || !response?.access_token) {
            reject(new Error('Сессия Google истекла — войдите заново'));
            return;
          }
          resolve(response);
        },
        error_callback: (error) => {
          reject(new Error(error?.message || 'Сессия Google истекла — войдите заново'));
        },
      });
      client.requestAccessToken({ prompt: '' });
    } catch (error) {
      reject(error);
    }
  });
  const value = {
    accessToken: result.access_token,
    expiresAt: Date.now() + Math.max(60, Number(result.expires_in) || 3600) * 1000,
    scope: result.scope || SCOPE,
    profile: profile || readSession()?.profile || null,
  };
  saveSession(value);
  return value;
}

async function ensureToken() {
  const active = readSession();
  if (active) return active.accessToken;
  const renewed = await requestSilentToken();
  return renewed.accessToken;
}

async function driveRequest(url, options = {}, retry = true) {
  const token = await ensureToken();
  const headers = { ...(options.headers || {}), Authorization: `Bearer ${token}` };
  const response = await fetch(url, { ...options, headers });
  if (response.status === 401 && retry) {
    saveSession(null);
    return driveRequest(url, options, false);
  }
  if (!response.ok) {
    let message = `Google Drive: HTTP ${response.status}`;
    try {
      const data = await response.json();
      if (data?.error?.message) message = data.error.message;
    } catch {
      /* ignore */
    }
    throw new Error(message);
  }
  return response;
}

async function driveJson(url, options = {}) {
  const response = await driveRequest(url, options);
  return response.json();
}

function jsonOptions(method, body, fields = 'id,name,appProperties') {
  return {
    method,
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
    body: JSON.stringify(body),
  };
}

async function ensureFolder() {
  if (folderId) return folderId;
  const query = encodeURIComponent(
    `name = '${FOLDER_NAME}' and mimeType = '${FOLDER_MIME}' and trashed = false`,
  );
  const list = await driveJson(
    `${DRIVE}/files?spaces=drive&q=${query}&fields=files(id,name)&pageSize=10`,
  );
  if (list.files?.length) {
    folderId = list.files[0].id;
    return folderId;
  }
  const created = await driveJson(
    `${DRIVE}/files?fields=id`,
    jsonOptions('POST', { name: FOLDER_NAME, mimeType: FOLDER_MIME }),
  );
  folderId = created.id;
  return folderId;
}

async function listFolderFiles() {
  const folder = await ensureFolder();
  const files = [];
  let pageToken = '';
  do {
    const params = new URLSearchParams({
      q: `'${folder}' in parents and trashed = false`,
      fields: 'nextPageToken,files(id,name,mimeType,size,createdTime,modifiedTime,appProperties)',
      pageSize: '1000',
      spaces: 'drive',
    });
    if (pageToken) params.set('pageToken', pageToken);
    const data = await driveJson(`${DRIVE}/files?${params.toString()}`);
    files.push(...(data.files || []));
    pageToken = data.nextPageToken || '';
  } while (pageToken);
  return files;
}

function remoteDesignsFromFiles(files) {
  const projects = new Map();
  const thumbs = new Map();
  for (const file of files) {
    const props = file.appProperties || {};
    if (!props.designId) continue;
    if (props.kubik3dType === 'project') projects.set(props.designId, file);
    else if (props.kubik3dType === 'thumb') thumbs.set(props.designId, file);
  }
  return [...projects.entries()].map(([id, file]) => {
    const props = file.appProperties || {};
    return {
      id,
      name: props.designName || file.name.replace(/\.[^.]+$/, ''),
      updatedAt: props.updatedAt || file.modifiedTime || new Date().toISOString(),
      createdAt: props.createdAt || file.createdTime || null,
      bytes: Number(props.bytes) || Number(file.size) || 0,
      triangles: Number(props.triangles) || 0,
      fileId: file.id,
      thumbFileId: thumbs.get(id)?.id || null,
    };
  });
}

function tombstonesFromFiles(files) {
  const tombstones = new Map();
  for (const file of files) {
    const props = file.appProperties || {};
    if (props.kubik3dType !== 'tombstone' || !props.designId) continue;
    tombstones.set(props.designId, {
      designId: props.designId,
      deletedAt: props.deletedAt || file.modifiedTime || new Date().toISOString(),
      fileId: file.id,
    });
  }
  return tombstones;
}

export async function listCloudDesigns() {
  if (!getGoogleState().signedIn) throw new Error('Сначала войдите в Google');
  const files = await listFolderFiles();
  return remoteDesignsFromFiles(files);
}

async function downloadText(fileId) {
  const response = await driveRequest(`${DRIVE}/files/${fileId}?alt=media`);
  return response.text();
}

async function downloadDataUrl(fileId, mimeType = 'image/jpeg') {
  if (!fileId) return null;
  try {
    const response = await driveRequest(`${DRIVE}/files/${fileId}?alt=media`);
    const blob = await response.blob();
    return await blobToDataUrl(blob, mimeType);
  } catch {
    return null;
  }
}

function blobToDataUrl(blob, fallbackMime) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error || new Error('Не удалось прочитать файл'));
    reader.readAsDataURL(blob.type ? blob : new Blob([blob], { type: fallbackMime }));
  });
}

function dataUrlToBlob(dataUrl) {
  return fetch(dataUrl).then((response) => response.blob());
}

function safeName(value) {
  const name = String(value || 'Без названия')
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return (name || 'Без названия').slice(0, 70);
}

async function upsertFile(existingId, { name, mimeType, appProperties, parent, body }) {
  let id = existingId || null;
  if (!id) {
    const created = await driveJson(
      `${DRIVE}/files?fields=id`,
      jsonOptions('POST', {
        name,
        mimeType,
        appProperties,
        parents: [parent],
      }),
    );
    id = created.id;
  } else {
    await driveJson(
      `${DRIVE}/files/${id}?fields=id`,
      jsonOptions('PATCH', { name, appProperties }),
    );
  }
  await driveRequest(`${UPLOAD}/files/${id}?uploadType=media&fields=id`, {
    method: 'PATCH',
    headers: { 'Content-Type': mimeType },
    body,
  });
  return id;
}

async function uploadEntry(entry, projectText, files = null) {
  const folder = await ensureFolder();
  const remoteFiles = files || (await listFolderFiles());
  const props = {
    kubik3dType: 'project',
    designId: entry.id,
    designName: entry.name.slice(0, 45),
    updatedAt: entry.updatedAt,
    createdAt: entry.createdAt || entry.updatedAt,
    bytes: String(projectText.length),
    triangles: String(Math.round(entry.triangles || 0)),
  };
  const projectFile = remoteFiles.find(
    (file) => file.appProperties?.kubik3dType === 'project'
      && file.appProperties?.designId === entry.id,
  );
  const thumbFile = remoteFiles.find(
    (file) => file.appProperties?.kubik3dType === 'thumb'
      && file.appProperties?.designId === entry.id,
  );
  const baseName = safeName(entry.name);
  const projectId = await upsertFile(projectFile?.id, {
    name: `${baseName} (${entry.id}).kubik3d`,
    mimeType: 'application/octet-stream',
    appProperties: props,
    parent: folder,
    body: projectText,
  });
  let thumbId = thumbFile?.id || null;
  if (entry.thumbnail) {
    const blob = await dataUrlToBlob(entry.thumbnail);
    thumbId = await upsertFile(thumbFile?.id, {
      name: `${baseName} (${entry.id}).jpg`,
      mimeType: blob.type || 'image/jpeg',
      appProperties: {
        kubik3dType: 'thumb',
        designId: entry.id,
      },
      parent: folder,
      body: blob,
    });
  }
  return { projectId, thumbId };
}

export async function uploadDesignById(id) {
  if (!getGoogleState().signedIn) return null;
  const local = await readDesign(id);
  return uploadEntry(local.entry, local.projectText);
}

export async function deleteCloudDesign(id) {
  if (!getGoogleState().signedIn) return false;
  const folder = await ensureFolder();
  const files = await listFolderFiles();
  const project = files.find(
    (file) => file.appProperties?.kubik3dType === 'project'
      && file.appProperties?.designId === id,
  );
  const thumb = files.find(
    (file) => file.appProperties?.kubik3dType === 'thumb'
      && file.appProperties?.designId === id,
  );
  const existingTombstone = files.find(
    (file) => file.appProperties?.kubik3dType === 'tombstone'
      && file.appProperties?.designId === id,
  );
  for (const file of [project, thumb]) {
    if (!file) continue;
    await driveRequest(`${DRIVE}/files/${file.id}`, { method: 'DELETE' });
  }
  const deletedAt = new Date().toISOString();
  await upsertFile(existingTombstone?.id, {
    name: `deleted (${id}).json`,
    mimeType: 'application/json',
    appProperties: {
      kubik3dType: 'tombstone',
      designId: id,
      deletedAt,
    },
    parent: folder,
    body: JSON.stringify({ designId: id, deletedAt }),
  });
  return true;
}

function newer(a, b) {
  const at = Date.parse(a || '');
  const bt = Date.parse(b || '');
  if (Number.isNaN(at)) return false;
  if (Number.isNaN(bt)) return true;
  return at > bt + 750;
}

export async function syncGoogleDesigns() {
  if (!getGoogleState().signedIn) throw new Error('Сначала войдите в Google');
  if (designsBackend() !== 'browser') {
    throw new Error('Синхронизация Google доступна в браузерной версии');
  }
  const files = await listFolderFiles();
  const remote = remoteDesignsFromFiles(files);
  const tombstones = tombstonesFromFiles(files);
  const localData = await listDesigns();
  const local = new Map((localData.designs || []).map((entry) => [entry.id, entry]));
  const stats = { uploaded: 0, downloaded: 0, deleted: 0, skipped: 0, errors: [] };
  const remoteIds = new Set();

  for (const [id, tombstone] of tombstones) {
    const localEntry = local.get(id);
    if (!localEntry) continue;
    try {
      if (newer(tombstone.deletedAt, localEntry.updatedAt)) {
        await deleteDesignRecord(id);
        local.delete(id);
        stats.deleted += 1;
      } else {
        // Локальная версия новее удаления — проект воскрешаем.
        await driveRequest(`${DRIVE}/files/${tombstone.fileId}`, { method: 'DELETE' });
      }
    } catch (error) {
      stats.errors.push(`${localEntry.name}: ${error.message}`);
    }
  }

  for (const entry of remote) {
    remoteIds.add(entry.id);
    const localEntry = local.get(entry.id);
    try {
      if (!localEntry) {
        const projectText = await downloadText(entry.fileId);
        const thumbnail = await downloadDataUrl(entry.thumbFileId);
        await importDesignRecord({
          id: entry.id,
          name: entry.name,
          createdAt: entry.createdAt,
          updatedAt: entry.updatedAt,
          projectText,
          thumbnail,
          triangles: entry.triangles,
          bytes: entry.bytes || projectText.length,
        });
        stats.downloaded += 1;
      } else if (newer(entry.updatedAt, localEntry.updatedAt)) {
        const projectText = await downloadText(entry.fileId);
        const thumbnail = await downloadDataUrl(entry.thumbFileId);
        await importDesignRecord({
          id: entry.id,
          name: entry.name,
          createdAt: entry.createdAt || localEntry.createdAt,
          updatedAt: entry.updatedAt,
          projectText,
          thumbnail,
          triangles: entry.triangles,
          bytes: entry.bytes || projectText.length,
        });
        stats.downloaded += 1;
      } else if (newer(localEntry.updatedAt, entry.updatedAt)) {
        const full = await readDesign(entry.id);
        await uploadEntry(full.entry, full.projectText, files);
        stats.uploaded += 1;
      } else {
        stats.skipped += 1;
      }
    } catch (error) {
      stats.errors.push(`${entry.name}: ${error.message}`);
    }
  }

  for (const [id, localEntry] of local) {
    if (remoteIds.has(id)) continue;
    try {
      const full = await readDesign(id);
      await uploadEntry(full.entry, full.projectText, files);
      stats.uploaded += 1;
    } catch (error) {
      stats.errors.push(`${localEntry.name}: ${error.message}`);
    }
  }

  storageSet(localStorage, LAST_SYNC_KEY, new Date().toISOString());
  return stats;
}
