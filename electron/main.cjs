const { app, BrowserWindow, Menu, dialog, session, shell, ipcMain } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');

const isSmoke = process.argv.some((arg) => arg.startsWith('--smoke-test'));
const smokeArg = process.argv.find((arg) => arg.startsWith('--smoke-test='));
const smokePath = smokeArg
  ? smokeArg.slice('--smoke-test='.length)
  : path.join(os.tmpdir(), 'kubik3d-smoke.png');

/**
 * Портативное приложение хранит настройки рядом с EXE. Это надёжнее, чем
 * %APPDATA% (который может быть недоступен в ограниченных профилях), и
 * позволяет носить программу на флешке. Если рядом с EXE писать нельзя,
 * пробуем LocalAppData, затем временную папку.
 */
function prepareUserData() {
  if (process.argv.some((arg) => arg.startsWith('--user-data-dir='))) return;
  const candidates = [];
  if (process.env.PORTABLE_EXECUTABLE_DIR) {
    candidates.push(path.join(process.env.PORTABLE_EXECUTABLE_DIR, 'Kubik3D-data'));
  }
  try {
    candidates.push(path.join(path.dirname(app.getPath('exe')), 'Kubik3D-data'));
  } catch {
    /* ignore */
  }
  if (process.env.LOCALAPPDATA) {
    candidates.push(path.join(process.env.LOCALAPPDATA, 'Kubik3D'));
  }
  if (process.env.APPDATA) {
    candidates.push(path.join(process.env.APPDATA, 'Kubik3D'));
  }
  candidates.push(path.join(os.tmpdir(), 'Kubik3D-data'));

  for (const dir of candidates) {
    try {
      fs.mkdirSync(dir, { recursive: true });
      fs.accessSync(dir, fs.constants.W_OK);
      app.setPath('userData', dir);
      console.log(`userData: ${dir}`);
      return;
    } catch {
      /* пробуем следующий вариант */
    }
  }
}

prepareUserData();

let designsDirCache = null;

function canWriteDirectory(directory) {
  try {
    fs.mkdirSync(directory, { recursive: true });
    const probe = path.join(directory, `.write-test-${process.pid}`);
    fs.writeFileSync(probe, 'ok');
    fs.unlinkSync(probe);
    return true;
  } catch {
    return false;
  }
}

/**
 * Дизайны лежат рядом с программой: Kubik3D-designs.
 * В упакованной версии это папка с Kubik3D.exe/Kubik3D-app.exe.
 * Если туда писать нельзя, используется userData (Kubik3D-data), затем temp.
 */
function designsDirectory() {
  if (designsDirCache) return designsDirCache;
  const candidates = [];
  if (app.isPackaged) {
    if (process.env.PORTABLE_EXECUTABLE_DIR) {
      candidates.push(path.join(process.env.PORTABLE_EXECUTABLE_DIR, 'Kubik3D-designs'));
    }
    try {
      candidates.push(path.join(path.dirname(app.getPath('exe')), 'Kubik3D-designs'));
    } catch {
      /* ignore */
    }
  }
  candidates.push(path.join(app.getPath('userData'), 'designs'));
  candidates.push(path.join(os.tmpdir(), 'Kubik3D-designs'));
  for (const directory of candidates) {
    if (canWriteDirectory(directory)) {
      designsDirCache = directory;
      return directory;
    }
  }
  throw new Error('Не удалось найти папку для сохранения дизайнов');
}

function designIndexPath(directory) {
  return path.join(directory, 'designs.json');
}

function readDesignIndex(directory) {
  const file = designIndexPath(directory);
  try {
    const data = JSON.parse(fs.readFileSync(file, 'utf8'));
    return {
      version: 1,
      designs: Array.isArray(data?.designs) ? data.designs : [],
    };
  } catch {
    return { version: 1, designs: [] };
  }
}

function writeDesignIndex(directory, index) {
  const file = designIndexPath(directory);
  const temp = `${file}.tmp`;
  fs.writeFileSync(temp, JSON.stringify(index, null, 2), 'utf8');
  try {
    fs.renameSync(temp, file);
  } catch {
    // На Windows rename поверх существующего файла иногда запрещён.
    fs.copyFileSync(temp, file);
    fs.unlinkSync(temp);
  }
}

function safeDesignId(value) {
  return typeof value === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(value) ? value : null;
}

function makeDesignId() {
  return `d${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}

function dataUrlToImage(dataUrl) {
  if (typeof dataUrl !== 'string') return null;
  const match = dataUrl.match(/^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=\s]+)$/);
  if (!match) return null;
  const mime = match[1].toLowerCase();
  const extension = mime === 'image/jpeg' ? 'jpg' : mime === 'image/webp' ? 'webp' : 'png';
  const buffer = Buffer.from(match[2].replace(/\s+/g, ''), 'base64');
  if (!buffer.length || buffer.length > 8 * 1024 * 1024) return null;
  return { mime, extension, buffer };
}

function readThumbnailDataUrl(directory, fileName) {
  if (!fileName) return null;
  const file = path.join(directory, path.basename(fileName));
  if (!fs.existsSync(file)) return null;
  const extension = path.extname(file).toLowerCase();
  const mime =
    extension === '.jpg' || extension === '.jpeg'
      ? 'image/jpeg'
      : extension === '.webp'
        ? 'image/webp'
        : 'image/png';
  return `data:${mime};base64,${fs.readFileSync(file).toString('base64')}`;
}

function designEntry(directory, entry) {
  return {
    id: entry.id,
    name: entry.name || 'Без названия',
    createdAt: entry.createdAt || null,
    updatedAt: entry.updatedAt || null,
    bytes: Number(entry.bytes) || 0,
    triangles: Number(entry.triangles) || 0,
    thumbnail: readThumbnailDataUrl(directory, entry.thumb),
  };
}

function registerDesignHandlers() {
  ipcMain.handle('designs:list', async () => {
    const directory = designsDirectory();
    const index = readDesignIndex(directory);
    const designs = [];
    for (const entry of index.designs) {
      const id = safeDesignId(entry?.id);
      if (!id) continue;
      const projectFile = path.join(directory, `${id}.kubik3d`);
      if (!fs.existsSync(projectFile)) continue;
      designs.push(designEntry(directory, { ...entry, id }));
    }
    designs.sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));
    return { dir: directory, designs };
  });

  ipcMain.handle('designs:save', async (_event, payload = {}) => {
    const directory = designsDirectory();
    const name = String(payload.name || 'Без названия').trim().slice(0, 80) || 'Без названия';
    const projectText = typeof payload.projectText === 'string' ? payload.projectText : '';
    if (!projectText) throw new Error('Пустой файл проекта');
    const index = readDesignIndex(directory);
    const requestedId = safeDesignId(payload.id);
    const id = requestedId || makeDesignId();
    const existing = index.designs.find((entry) => entry.id === id);
    const now = new Date().toISOString();

    const projectFile = path.join(directory, `${id}.kubik3d`);
    fs.writeFileSync(projectFile, projectText, 'utf8');

    let thumb = existing?.thumb || null;
    const image = dataUrlToImage(payload.thumbnail);
    if (image) {
      for (const oldExtension of ['png', 'jpg', 'webp']) {
        const oldFile = path.join(directory, `${id}.${oldExtension}`);
        if (oldFile !== path.join(directory, `${id}.${image.extension}`) && fs.existsSync(oldFile)) {
          try {
            fs.unlinkSync(oldFile);
          } catch {
            /* ignore */
          }
        }
      }
      thumb = `${id}.${image.extension}`;
      fs.writeFileSync(path.join(directory, thumb), image.buffer);
    }

    const entry = {
      id,
      name,
      createdAt: existing?.createdAt || now,
      updatedAt: now,
      bytes: projectText.length,
      triangles: Math.max(0, Math.round(Number(payload.triangles) || 0)),
      thumb,
      file: `${id}.kubik3d`,
    };
    index.designs = index.designs.filter((item) => item.id !== id);
    index.designs.push(entry);
    writeDesignIndex(directory, index);
    return { dir: directory, entry: designEntry(directory, entry) };
  });

  ipcMain.handle('designs:read', async (_event, rawId) => {
    const directory = designsDirectory();
    const id = safeDesignId(rawId);
    if (!id) throw new Error('Некорректный идентификатор проекта');
    const file = path.join(directory, `${id}.kubik3d`);
    if (!fs.existsSync(file)) throw new Error('Проект не найден в папке Kubik3D-designs');
    const index = readDesignIndex(directory);
    const entry = index.designs.find((item) => item.id === id);
    return {
      dir: directory,
      projectText: fs.readFileSync(file, 'utf8'),
      entry: designEntry(directory, entry || { id }),
    };
  });

  ipcMain.handle('designs:remove', async (_event, rawId) => {
    const directory = designsDirectory();
    const id = safeDesignId(rawId);
    if (!id) throw new Error('Некорректный идентификатор проекта');
    const index = readDesignIndex(directory);
    const entry = index.designs.find((item) => item.id === id);
    for (const extension of ['kubik3d', 'png', 'jpg', 'webp']) {
      const file = path.join(directory, `${id}.${extension}`);
      if (fs.existsSync(file)) {
        try {
          fs.unlinkSync(file);
        } catch {
          /* ignore */
        }
      }
    }
    index.designs = index.designs.filter((item) => item.id !== id);
    writeDesignIndex(directory, index);
    return { ok: true, dir: directory, removed: Boolean(entry) };
  });

  ipcMain.handle('designs:open-folder', async () => {
    const directory = designsDirectory();
    const error = await shell.openPath(directory);
    if (error) throw new Error(error);
    return { ok: true, dir: directory };
  });
}

let mainWindow = null;

if (!isSmoke) {
  const gotLock = app.requestSingleInstanceLock();
  if (!gotLock) {
    app.quit();
  } else {
    app.on('second-instance', () => {
      if (!mainWindow) return;
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    });
  }
}

app.setAppUserModelId('ru.kubik3d.app');
app.commandLine.appendSwitch('enable-unsafe-swiftshader');

function saveDialogFor(item) {
  const suggested = item.getFilename() || 'model.stl';
  const ext = path.extname(suggested).toLowerCase();
  let filters = [{ name: 'Все файлы', extensions: ['*'] }];
  if (ext === '.stl') filters = [{ name: 'STL-модель', extensions: ['stl'] }];
  else if (ext === '.kubik3d' || ext === '.json') {
    filters = [{ name: 'Проект Кубик3D', extensions: ['kubik3d', 'json'] }];
  }
  const target = dialog.showSaveDialogSync(mainWindow, {
    title: 'Сохранить файл',
    defaultPath: path.join(app.getPath('downloads'), suggested),
    filters,
  });
  if (!target) {
    item.cancel();
    return;
  }
  item.setSavePath(target);
}

const DEMO_SCRIPT = `
(async () => {
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const app = window.kubik;
  if (!app) return { error: 'app not found' };
  app.resetProject();
  app.project.name = 'Подставка для телефона';
  app.renderControls();

  const add = (kind, setup) => {
    app.addShape(kind);
    const node = app.project.nodes[app.project.nodes.length - 1];
    setup(node);
    return node;
  };

  const base = add('box', (node) => {
    node.name = 'Основание';
    Object.assign(node.params, { width: 72, depth: 46, height: 6, cornerRadius: 4 });
    node.pos = [0, 0, 3];
    node.color = '#6b9cf5';
  });

  const hole = add('cylinder', (node) => {
    node.name = 'Отверстие под кабель';
    Object.assign(node.params, { radius: 5, height: 30, sides: 64 });
    node.pos = [0, 4, 12];
    node.isHole = true;
  });

  app.select([base.id, hole.id]);
  app.groupSelection();
  const group = app.project.nodes[0];
  group.name = 'Основание';

  add('cylinder', (node) => {
    node.name = 'Стойка';
    Object.assign(node.params, { radius: 8, height: 16, sides: 64 });
    node.pos = [-20, 0, 14];
    node.color = '#f2a65a';
  });

  add('torus', (node) => {
    node.name = 'Кольцо';
    Object.assign(node.params, { radius: 10, tube: 3, radialSegments: 20, tubularSegments: 64 });
    node.pos = [20, 0, 9];
    node.color = '#56c7b4';
  });

  add('text', (node) => {
    node.name = 'Надпись';
    Object.assign(node.params, { text: 'КУБИК', size: 11, depth: 3, curveSegments: 10 });
    node.pos = [0, 16.5, 7.5];
    node.color = '#f3ede1';
  });

  app.select([group.id]);
  app.setMode('translate');
  app.viewer.setView('fit');
  app.commit('Демо');
  app.viewer.sync();
  app.renderAll();
  await sleep(1200);
  const info = app.inspectScene(false);
  let designTest = null;
  if (window.kubikDesktop?.designs) {
    try {
      const entry = await app.performSaveDesign('SMOKE design', null);
      const list = await window.kubikDesktop.designs.list();
      const read = await window.kubikDesktop.designs.read(entry.id);
      await window.kubikDesktop.designs.remove(entry.id);
      designTest = {
        saved: Boolean(entry?.id),
        count: list.designs.length,
        bytes: read.projectText.length,
        dir: list.dir
      };
    } catch (error) {
      designTest = { error: String(error) };
    }
  }
  return {
    nodes: app.project.nodes.length,
    selection: app.project.selection.length,
    csg: app.csgEngine,
    inspect: info && { openEdges: info.openEdges, nonManifold: info.nonManifoldEdges, tris: info.triangles },
    canvas: [app.viewer.canvas.width, app.viewer.canvas.height],
    title: document.title,
    designs: designTest
  };
})()
`;

async function runSmoke(window) {
  try {
    await new Promise((resolve) => setTimeout(resolve, 1800));
    const result = await window.webContents.executeJavaScript(DEMO_SCRIPT, true);
    await new Promise((resolve) => setTimeout(resolve, 1200));
    const image = await window.webContents.capturePage();
    fs.mkdirSync(path.dirname(smokePath), { recursive: true });
    fs.writeFileSync(smokePath, image.toPNG());
    console.log(`SMOKE_RESULT ${JSON.stringify(result)}`);
    console.log(`SMOKE_SCREENSHOT ${smokePath}`);
    app.exit(0);
  } catch (error) {
    console.error('SMOKE_ERROR', error);
    app.exit(1);
  }
}

function createWindow() {
  const iconPath = path.join(__dirname, '..', 'assets', 'icon.png');
  mainWindow = new BrowserWindow({
    width: 1600,
    height: 980,
    minWidth: 1100,
    minHeight: 700,
    show: false,
    backgroundColor: '#0a0c10',
    title: 'Кубик3D',
    icon: fs.existsSync(iconPath) ? iconPath : undefined,
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
      devTools: false,
      backgroundThrottling: false,
    },
  });

  Menu.setApplicationMenu(null);
  mainWindow.setMenuBarVisibility(false);

  mainWindow.webContents.on('console-message', (event, level, message) => {
    const severity = event && event.level !== undefined ? event.level : level;
    const text = event && event.message !== undefined ? event.message : message;
    const isError =
      severity === 'error' || severity === 3 || (typeof severity === 'number' && severity >= 2);
    if (isError) console.log(`[renderer] ${text}`);
  });
  mainWindow.webContents.on('render-process-gone', (_event, details) => {
    dialog.showErrorBox(
      'Кубик3D',
      `Графический процесс завершился (${details.reason}). Попробуйте перезапустить приложение.`,
    );
  });
  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (!url.startsWith('file://')) {
      event.preventDefault();
      shell.openExternal(url).catch(() => {});
    }
  });
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//.test(url)) shell.openExternal(url).catch(() => {});
    return { action: 'deny' };
  });

  const htmlPath = path.join(__dirname, '..', 'dist', 'Kubik3D.html');
  mainWindow.loadFile(htmlPath);

  mainWindow.webContents.on('did-fail-load', (_event, code, description) => {
    dialog.showErrorBox(
      'Кубик3D',
      `Не удалось загрузить интерфейс (${code}: ${description}).\nПроверьте целостность папки приложения.`,
    );
  });

  if (isSmoke) {
    mainWindow.webContents.once('did-finish-load', () => runSmoke(mainWindow));
  } else {
    mainWindow.once('ready-to-show', () => {
      mainWindow.show();
      mainWindow.focus();
    });
  }
}

app.whenReady().then(() => {
  registerDesignHandlers();
  session.defaultSession.setPermissionRequestHandler((_webContents, _permission, callback) => {
    callback(false);
  });
  session.defaultSession.on('will-download', (_event, item) => {
    if (isSmoke) {
      item.cancel();
      return;
    }
    saveDialogFor(item);
  });
  session.defaultSession.setSpellCheckerEnabled(false);

  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  app.quit();
});
