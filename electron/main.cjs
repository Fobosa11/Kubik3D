const { app, BrowserWindow, Menu, dialog, session, shell } = require('electron');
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
  return {
    nodes: app.project.nodes.length,
    selection: app.project.selection.length,
    csg: app.csgEngine,
    inspect: info && { openEdges: info.openEdges, nonManifold: info.nonManifoldEdges, tris: info.triangles },
    canvas: [app.viewer.canvas.width, app.viewer.canvas.height],
    title: document.title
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
