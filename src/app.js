import * as THREE from 'three';
import { History } from './core/history.js';
import {
  SHAPE_LIBRARY,
  THREAD_PRESETS,
  createMeshNode,
  createShapeNode,
  getBaseGeometry,
} from './core/shapes.js';
import {
  alignSelection,
  centerOnBed,
  createGroupFromSelection,
  createProject,
  deleteNodes,
  dropToWorkplane,
  insertNodes,
  nodeBBox,
  restoreProject,
  selectedNodes,
  snapshotProject,
  topOfSelection,
  typeLabel,
  ungroupNode,
} from './core/project.js';
import {
  bumpCsg,
  clearCsgCache,
  evaluateGroupResult,
  evaluateWorld,
  isManifoldReady,
  subtractSolids,
  unionSolids,
} from './core/csg.js';
import { buildChamferCutters, buildFacePrism } from './core/faces.js';
import {
  deleteDesign as deleteDesignRecord,
  designsBackend,
  listDesigns,
  openDesignsFolder,
  readDesign,
  saveDesign as saveDesignRecord,
} from './core/designs.js';
import {
  deleteCloudDesign,
  getGoogleClientId,
  getGoogleState,
  preloadGoogleIdentity,
  restoreGoogleSession,
  setGoogleClientId,
  signInGoogle,
  signOutGoogle,
  syncGoogleDesigns,
  uploadDesignById,
} from './core/google-drive.js';
import {
  SKETCH_PRESETS,
  createSketchPreset,
  sketchLayers,
  resolveSketchPolygons,
  polygonBounds,
  roundedContour,
} from './core/sketch.js';
import {
  createAsset,
  geometriesToAsciiSTL,
  geometriesToBinarySTL,
  normalizeImportedGeometry,
  parseModelFile,
} from './core/stl.js';
import {
  inspectModel,
  meshVolume,
  triangleCount,
} from './core/analysis.js';
import {
  autosaveProject,
  clearAutosave,
  loadAutosave,
  projectFileName,
  projectFromFile,
  projectToFile,
} from './core/project-io.js';
import { Viewer } from './viewer.js';
import { HOSE_STL_PARTS } from './assets/hose-parts.js';
import { STLLoader } from 'three/addons/loaders/STLLoader.js';
import { alignIcon, icon, shapeIcon } from './icons.js';
import {
  DEG,
  cloneNode,
  collectTree,
  downloadBlob,
  fmt,
  nextTick,
  safeFilename,
  setNodeFromMatrix,
  worldMatrix,
} from './core/util.js';
import {
  confirmDialog,
  showCheckDialog,
  showExportDialog,
  showHelpDialog,
  showImportDialog,
  showSettingsDialog,
} from './dialogs.js';

const PALETTE = [
  '#f2a65a',
  '#56c7b4',
  '#6b9cf5',
  '#ee7b74',
  '#b083e8',
  '#b4d36a',
  '#e7d6b8',
  '#f3ede1',
];

const SNAP_LABEL = (value) =>
  Number(value) > 0 ? `Шаг ${fmt(value, 1)} мм` : 'Без привязки';

function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function contentHash(project) {
  const data = JSON.parse(snapshotProject(project));
  delete data.selection;
  return JSON.stringify(data);
}

function round(value, digits = 2) {
  return Number(Number(value).toFixed(digits));
}

function numberFormat(value) {
  return new Intl.NumberFormat('ru-RU').format(Math.round(value));
}

export class App {
  constructor() {
    this.dom = {
      app: document.getElementById('app'),
      canvas: document.getElementById('canvas'),
      viewport: document.getElementById('viewport'),
      shapeGrid: document.getElementById('shape-grid'),
      inspector: document.getElementById('inspector'),
      tree: document.getElementById('tree'),
      treeCount: document.getElementById('tree-count'),
      projectName: document.getElementById('project-name'),
      savedDot: document.getElementById('saved-dot'),
      emptyState: document.getElementById('empty-state'),
      viewportHint: document.getElementById('viewport-hint'),
      statusSelection: document.getElementById('status-selection'),
      statusScene: document.getElementById('status-scene'),
      statusWorkplane: document.getElementById('status-workplane'),
      statusSnap: document.getElementById('status-snap'),
      statusBed: document.getElementById('status-bed'),
      statusTris: document.getElementById('status-tris'),
      statusFps: document.getElementById('status-fps'),
      workplaneInput: document.getElementById('workplane-input'),
      snapSelect: document.getElementById('snap-select'),
      snapCustom: document.getElementById('snap-custom'),
      bedVolumeCheck: document.getElementById('bed-volume-check'),
      gridCheck: document.getElementById('grid-check'),
      modeSwitch: document.getElementById('mode-switch'),
      btnUndo: document.getElementById('btn-undo'),
      btnRedo: document.getElementById('btn-redo'),
      btnGroup: document.getElementById('btn-group'),
      btnUngroup: document.getElementById('btn-ungroup'),
      btnWpTop: document.getElementById('wp-top'),
      btnIso: document.getElementById('btn-iso'),
      btnOrtho: document.getElementById('btn-ortho'),
      btnFace: document.getElementById('btn-face-mode'),
      busy: document.getElementById('busy-overlay'),
      busyLabel: document.getElementById('busy-label'),
      dropOverlay: document.getElementById('drop-overlay'),
      toastRoot: document.getElementById('toast-root'),
      modalRoot: document.getElementById('modal-root'),
      modalTitle: document.getElementById('modal-title'),
      modalBody: document.getElementById('modal-body'),
      modalFoot: document.getElementById('modal-foot'),
      fileProject: document.getElementById('file-project'),
      fileModels: document.getElementById('file-models'),
      viewToolbar: document.getElementById('view-toolbar'),
      rightTabs: document.getElementById('right-tabs'),
      tabInspector: document.getElementById('tab-inspector'),
      tabTree: document.getElementById('tab-tree'),
    };

    this.assets = new Map();
    this.project = createProject();
    this.project.__assets = this.assets;
    this.ui = this;
    this.history = new History(snapshotProject(this.project));
    this.savedHash = contentHash(this.project);
    this.clipboard = null;
    this.expanded = new Set();
    this.mode = 'translate';
    this.faceMode = false;
    this.faceSelections = [];
    this.chamferWidth = 1;
    this.chamferSmooth = 3;
    this.extrudeDistance = 2;
    this.rotationAngle = 90;
    this.rotationAxis = 2;
    this._autosaveTimer = null;
    this._designAutosaveTimer = null;
    this._designAutosaveRunning = false;
    this._designSavedHash = null;
    this._savingDesign = false;
    this._googleUploadRunning = false;
    this._googleAutoSyncRunning = false;
    this._lastGoogleAutoSync = 0;
    this._toastCount = 0;
    this._viewportHintHTML = this.dom.viewportHint.innerHTML;
    this.csgEngine = isManifoldReady() ? 'manifold' : 'bvh';
    restoreGoogleSession();
    preloadGoogleIdentity();

    this.buildChrome();
    this.buildShapeGrid();
    this.viewer = new Viewer(this.dom.canvas, this);
    this.viewer.setSnap(this.project.snap);
    this.viewer.setMode(this.mode);
    this.bindEvents();
    this.loadUiPreferences();
    this.restoreSession();
    this.renderAll();
    this.viewer.sync();
    this.markSaved(this.savedHash);
  }

  /* ───────────────────────────── инициализация ───────────────────────────── */

  buildChrome() {
    document.getElementById('brand-logo').innerHTML = icon('cube', 19);
    this.dom.btnUndo.innerHTML = icon('undo');
    this.dom.btnRedo.innerHTML = icon('redo');
    document.getElementById('btn-check').innerHTML = icon('check');
    document.querySelectorAll('[data-icon]').forEach((element) => {
      element.innerHTML = icon(element.dataset.icon, 16);
    });
    this.dom.btnOrtho.textContent = 'Орто';
  }

  buildShapeGrid() {
    const tile = (def) => `
      <button class="shape-tile" data-kind="${def.kind}" title="${escapeHtml(def.hint)}">
        ${shapeIcon(def.kind, 30)}
        <span>${escapeHtml(def.name)}</span>
      </button>`;
    const basic = SHAPE_LIBRARY.filter((def) => def.group !== 'engineering' && def.group !== 'internal');
    const engineering = SHAPE_LIBRARY.filter((def) => def.group === 'engineering');
    this.dom.shapeGrid.innerHTML = `
      <div class="shape-group-title">Базовые</div>
      <div class="shape-grid">${basic.map(tile).join('')}</div>
      <div class="shape-group-title">Инженерные</div>
      <div class="shape-grid">${engineering.map(tile).join('')}</div>
      <div class="shape-group-title">Готовые детали</div>
      <div class="shape-grid">
        <button class="shape-tile preset-tile" data-model-preset="stud-m8" title="Шпилька M8×30">
          ${shapeIcon('thread', 30)}<span>Шпилька M8</span>
        </button>
        <button class="shape-tile preset-tile" data-model-preset="nut-m8" title="Гайка M8 с резьбой">
          ${shapeIcon('prism', 30)}<span>Гайка M8</span>
        </button>
      </div>
      <div class="shape-group-title">Быстросъёмы для шланга · STL</div>
      <div class="shape-grid">
        ${HOSE_STL_PARTS.map(
          (part) => `
          <button class="shape-tile preset-tile hose-part-tile" data-hose-part="${part.id}" title="${escapeHtml(part.hint)}">
            ${shapeIcon('quickConnect', 30)}<span>${escapeHtml(part.name)}</span>
          </button>`,
        ).join('')}
      </div>`;
  }

  bindEvents() {
    const dom = this.dom;

    dom.shapeGrid.addEventListener('click', (event) => {
      const hosePart = event.target.closest('[data-hose-part]');
      if (hosePart) {
        this.addHosePart(hosePart.dataset.hosePart);
        return;
      }
      const preset = event.target.closest('[data-model-preset]');
      if (preset) {
        this.addModelPreset(preset.dataset.modelPreset);
        return;
      }
      const tile = event.target.closest('[data-kind]');
      if (!tile) return;
      this.addShape(tile.dataset.kind);
    });

    dom.projectName.addEventListener('change', () => {
      const name = dom.projectName.value.trim() || 'Без названия';
      this.project.name = name;
      this.commit('Переименование проекта');
      this.scheduleAutosave();
    });
    dom.projectName.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') dom.projectName.blur();
    });

    document.getElementById('btn-new').addEventListener('click', () => this.newProject());
    document.getElementById('btn-open').addEventListener('click', () => this.openDesignLibrary());
    document.getElementById('btn-save').addEventListener('click', () => this.saveCurrentDesign());
    document.getElementById('btn-import').addEventListener('click', () => dom.fileModels.click());
    document.getElementById('btn-export').addEventListener('click', () => showExportDialog(this));
    document.getElementById('btn-check').addEventListener('click', () => showCheckDialog(this));
    document.getElementById('btn-help').addEventListener('click', () => showHelpDialog(this));
    document.getElementById('btn-settings').addEventListener('click', () => showSettingsDialog(this));
    dom.btnGroup.addEventListener('click', () => this.groupSelection());
    dom.btnUngroup.addEventListener('click', () => this.ungroupSelection());
    dom.btnUndo.addEventListener('click', () => this.undo());
    dom.btnRedo.addEventListener('click', () => this.redo());
    document.getElementById('btn-mirror-x').addEventListener('click', () => this.mirrorSelection(0));
    document.getElementById('btn-mirror-y').addEventListener('click', () => this.mirrorSelection(1));
    document.getElementById('btn-array').addEventListener('click', () => this.openArrayDialog());

    dom.modeSwitch.addEventListener('click', (event) => {
      const button = event.target.closest('[data-mode]');
      if (!button) return;
      this.setMode(button.dataset.mode);
    });

    dom.workplaneInput.addEventListener('change', () => {
      const value = Number(dom.workplaneInput.value);
      if (!Number.isFinite(value)) return;
      this.project.workplane = value;
      this.viewer.updateWorkplane();
      this.commit('Рабочая плоскость');
      this.renderStatus();
      this.scheduleAutosave();
    });
    document.getElementById('wp-zero').addEventListener('click', () => this.setWorkplane(0));
    dom.btnWpTop.addEventListener('click', () => {
      const top = topOfSelection(this.project);
      if (top === null) {
        this.toast('Сначала выберите объект', 'info');
        return;
      }
      this.setWorkplane(round(top, 2));
    });

    dom.snapSelect.addEventListener('change', () => {
      if (dom.snapSelect.value === 'custom') {
        dom.snapCustom.focus();
        return;
      }
      this.project.snap = Number(dom.snapSelect.value) || 0;
      if (this.project.snap > 0) dom.snapCustom.value = String(this.project.snap);
      this.viewer.setSnap(this.project.snap);
      this.renderStatus();
      this.scheduleAutosave();
    });
    dom.snapCustom.addEventListener('change', () => {
      const value = Number(dom.snapCustom.value);
      if (!Number.isFinite(value) || value < 0.1 || value > 10) {
        this.toast('Шаг сетки должен быть от 0,1 до 10 мм', 'error');
        dom.snapCustom.value = this.project.snap > 0 ? String(this.project.snap) : '1';
        return;
      }
      this.project.snap = value;
      dom.snapSelect.value = ['0.1', '0.25', '0.5', '1', '2', '5', '10'].includes(String(value))
        ? String(value)
        : 'custom';
      this.viewer.setSnap(value);
      this.renderStatus();
      this.scheduleAutosave();
    });

    dom.bedVolumeCheck.addEventListener('change', () => {
      this.project.showBedVolume = dom.bedVolumeCheck.checked;
      this.viewer.volumeGroup.visible = this.project.showBedVolume;
      this.commit('Область печати');
      this.scheduleAutosave();
    });

    dom.gridCheck.addEventListener('change', () => {
      this.viewer.setGridVisible(dom.gridCheck.checked);
      this.saveUiPreferences();
    });

    dom.viewToolbar.addEventListener('click', (event) => {
      const button = event.target.closest('[data-view]');
      if (!button) return;
      const view = button.dataset.view;
      if (view === 'face') {
        this.setFaceMode(!this.faceMode);
        return;
      }
      if (view === 'measure') {
        this.toggleMeasure();
        return;
      }
      if (view === 'ortho') {
        const ortho = this.viewer.setView('ortho');
        dom.btnOrtho.classList.toggle('active', ortho);
        return;
      }
      if (view === 'iso') {
        this.viewer.setView('iso');
        dom.btnIso?.classList.add('active');
        return;
      }
      dom.btnIso?.classList.remove('active');
      this.viewer.setView(view);
    });

    dom.viewToolbar.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter' && event.key !== ' ') return;
      const button = event.target.closest('[data-view]');
      if (!button) return;
      event.preventDefault();
      button.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    });

    document.querySelectorAll('[data-panel-toggle]').forEach((button) => {
      button.addEventListener('click', () => this.toggleTabletPanel(button.dataset.panelToggle));
    });
    document.querySelectorAll('[data-panel-close]').forEach((button) => {
      button.addEventListener('click', () => this.closeTabletPanels());
    });
    document.getElementById('panel-backdrop').addEventListener('click', () => this.closeTabletPanels());
    window.addEventListener('resize', () => {
      if (!window.matchMedia('(max-width: 980px)').matches) this.closeTabletPanels();
    });

    document.querySelectorAll('[data-quick]').forEach((button) => {
      button.addEventListener('click', () => {
        if (button.dataset.quick === 'import') dom.fileModels.click();
        else this.addShape(button.dataset.quick);
      });
    });

    dom.inspector.addEventListener('click', (event) => this.onInspectorClick(event));
    dom.inspector.addEventListener('change', (event) => this.onInspectorChange(event));
    dom.inspector.addEventListener('input', (event) => this.onInspectorInput(event));

    dom.tree.addEventListener('click', (event) => this.onTreeClick(event));
    dom.rightTabs.addEventListener('click', (event) => {
      const button = event.target.closest('[data-tab]');
      if (!button) return;
      this.setRightTab(button.dataset.tab);
    });

    dom.fileProject.addEventListener('change', () => {
      const file = dom.fileProject.files?.[0];
      dom.fileProject.value = '';
      if (file) this.openProject(file);
    });
    dom.fileModels.addEventListener('change', () => {
      const files = [...(dom.fileModels.files || [])];
      dom.fileModels.value = '';
      if (files.length) this.importFiles(files);
    });

    this.bindDragAndDrop();
    window.addEventListener('keydown', (event) => this.onKeyDown(event));
    window.addEventListener('beforeunload', () => this.flushAutosave());
    window.addEventListener('focus', () => this.autoSyncGoogle());
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) this.autoSyncGoogle();
    });

    document.getElementById('modal-close').addEventListener('click', () => this.closeModal());
    document.getElementById('modal-backdrop').addEventListener('click', () => this.closeModal());
  }

  bindDragAndDrop() {
    let dragDepth = 0;
    const viewport = this.dom.viewport;
    viewport.addEventListener('dragenter', (event) => {
      event.preventDefault();
      dragDepth += 1;
      this.dom.dropOverlay.classList.remove('hidden');
    });
    viewport.addEventListener('dragover', (event) => {
      event.preventDefault();
      event.dataTransfer.dropEffect = 'copy';
    });
    viewport.addEventListener('dragleave', () => {
      dragDepth = Math.max(0, dragDepth - 1);
      if (!dragDepth) this.dom.dropOverlay.classList.add('hidden');
    });
    viewport.addEventListener('drop', (event) => {
      event.preventDefault();
      dragDepth = 0;
      this.dom.dropOverlay.classList.add('hidden');
      const files = [...(event.dataTransfer.files || [])].filter((file) =>
        /\.(stl|obj)$/i.test(file.name),
      );
      if (files.length) this.importFiles(files);
      else this.toast('Нужен файл STL или OBJ', 'error');
    });
  }

  loadUiPreferences() {
    try {
      const data = JSON.parse(localStorage.getItem('kubik3d.ui') || '{}');
      if (data.grid === false) {
        this.dom.gridCheck.checked = false;
        this.viewer.setGridVisible(false);
      }
    } catch {
      /* ignore */
    }
  }

  saveUiPreferences() {
    try {
      localStorage.setItem(
        'kubik3d.ui',
        JSON.stringify({ grid: this.dom.gridCheck.checked }),
      );
    } catch {
      /* ignore */
    }
  }

  restoreSession() {
    const restored = loadAutosave(this.assets);
    if (!restored) return;
    this.project = restored.project;
    this.project.__assets = this.assets;
    this.history.reset(snapshotProject(this.project));
    this.savedHash = contentHash(this.project);
    try {
      this.viewer.sync();
    } catch (error) {
      console.error('Не удалось построить часть проекта', error);
      this.toast('Часть проекта не удалось построить — объекты можно удалить или исправить', 'error');
    }
    this.renderAll();
    if (restored.assetsOmitted) {
      this.toast(
        'Сессия восстановлена, но импортированные модели слишком большие для автосохранения — откройте файл проекта заново.',
        'error',
      );
    } else if (this.project.nodes.length) {
      this.toast('Восстановлена прошлая сессия', 'success', 'Новый проект', () => this.newProject(true));
    }
  }

  /* ───────────────────────────── состояние и история ───────────────────────────── */

  get selected() {
    return selectedNodes(this.project);
  }

  get selectionIds() {
    return this.project.selection;
  }

  commit(label = 'Изменение') {
    if (this.history.push(snapshotProject(this.project), label)) {
      this.markDirty();
      this.scheduleAutosave();
      this.renderHistory();
    }
  }

  markDirty() {
    this.dom.savedDot.classList.add('dirty');
    this.dom.savedDot.title = 'Есть несохранённые изменения';
  }

  markSaved(hash = null, force = false) {
    if (hash === null || force) this.savedHash = contentHash(this.project);
    if (contentHash(this.project) === this.savedHash) {
      this.dom.savedDot.classList.remove('dirty');
      this.dom.savedDot.title = 'Все изменения сохранены';
    } else {
      this.markDirty();
    }
  }

  refresh({ geometry = false, all = true } = {}) {
    if (geometry) bumpCsg();
    this.viewer.sync();
    if (all) this.renderAll();
    else this.renderStatus();
    this.viewer.requestRender?.();
  }

  afterMutation({ geometry = true, label = 'Изменение', all = true } = {}) {
    this.commit(label);
    this.refresh({ geometry, all });
    this.markSaved();
  }

  undo() {
    const state = this.history.undo();
    if (!state) return;
    restoreProject(this.project, state);
    this.project.__assets = this.assets;
    this.project.selection = this.project.selection.filter((id) =>
      this.project.nodes.some((node) => node.id === id),
    );
    bumpCsg();
    this.viewer.sync();
    this.renderAll();
    this.markSaved();
    this.scheduleAutosave();
  }

  redo() {
    const state = this.history.redo();
    if (!state) return;
    restoreProject(this.project, state);
    this.project.__assets = this.assets;
    bumpCsg();
    this.viewer.sync();
    this.renderAll();
    this.markSaved();
    this.scheduleAutosave();
  }

  scheduleAutosave() {
    clearTimeout(this._autosaveTimer);
    this._autosaveTimer = setTimeout(() => {
      autosaveProject(this);
    }, 900);
    if (this.project.designId) {
      clearTimeout(this._designAutosaveTimer);
      this._designAutosaveTimer = setTimeout(() => {
        this.autosaveLinkedDesign();
      }, 4000);
    }
  }

  async autosaveLinkedDesign(force = false) {
    if (!this.project.designId || this._savingDesign || this._designAutosaveRunning) return;
    const hash = contentHash(this.project);
    if (!force && hash === this._designSavedHash) return;
    this._designAutosaveRunning = true;
    try {
      const projectText = projectToFile(this.project, this.assets);
      await saveDesignRecord({
        id: this.project.designId,
        name: this.project.name,
        projectText,
        thumbnail: null,
        triangles: this.sceneTriangles(),
        bytes: projectText.length,
      });
      this._designSavedHash = hash;
      this.markSaved();
      this.pushDesignToGoogle(this.project.designId);
    } catch (error) {
      console.warn('Автосохранение дизайна не удалось', error);
    } finally {
      this._designAutosaveRunning = false;
    }
  }

  flushAutosave() {
    clearTimeout(this._autosaveTimer);
    autosaveProject(this);
  }

  /* ───────────────────────────── выбор и действия ───────────────────────────── */

  select(ids, additive = false) {
    if (additive && ids.length === 1) {
      const id = ids[0];
      this.project.selection = this.project.selection.includes(id)
        ? this.project.selection.filter((item) => item !== id)
        : [...this.project.selection, id];
    } else if (additive) {
      this.project.selection = [...new Set([...this.project.selection, ...ids])];
    } else {
      this.project.selection = [...ids];
    }
    this.project.selection = this.project.selection.filter((id) =>
      this.project.nodes.some((node) => node.id === id),
    );
    this.viewer.updateSelectionVisuals();
    this.renderInspector();
    this.renderTree();
    this.renderStatus();
    this.renderCombineButtons();
    this.updateEmptyState();
    this.dom.viewportHint.classList.add('faded');
    if (ids.length && window.matchMedia('(max-width: 980px)').matches) this.closeTabletPanels();
  }

  addShape(kind) {
    const node = createShapeNode(kind);
    node.color = PALETTE[this.project.nodes.length % PALETTE.length];
    const geometry = getBaseGeometry(node, this.assets);
    if (geometry) {
      if (!geometry.boundingBox) geometry.computeBoundingBox();
      node.pos = [0, 0, this.project.workplane - geometry.boundingBox.min.z];
    } else {
      node.pos = [0, 0, this.project.workplane];
    }
    node.name = this.uniqueName(node.name);
    this.project.nodes.push(node);
    this.project.selection = [node.id];
    this.afterMutation({ geometry: true, label: 'Добавить фигуру' });
    this.viewer.updateSelectionVisuals();
    this.renderAll();
    this.dom.viewportHint.classList.add('faded');
    if (window.matchMedia('(max-width: 980px)').matches) this.closeTabletPanels();
  }

  uniqueName(base) {
    const names = new Set();
    const walk = (nodes) => {
      for (const node of nodes) {
        names.add(node.name);
        if (node.children) walk(node.children);
      }
    };
    walk(this.project.nodes);
    if (!names.has(base)) return base;
    let index = 2;
    while (names.has(`${base} ${index}`)) index += 1;
    return `${base} ${index}`;
  }

  addModelPreset(preset) {
    const workplane = this.project.workplane;
    if (preset === 'stud-m8') {
      const node = createShapeNode('thread', {
        params: { diameter: 8, pitch: 1.25, length: 30, segments: 48 },
      });
      node.name = this.uniqueName('Шпилька M8×30');
      node.color = '#9fb4cf';
      const geometry = getBaseGeometry(node, this.assets);
      geometry.computeBoundingBox();
      node.pos = [0, 0, workplane - geometry.boundingBox.min.z];
      this.project.nodes.push(node);
      this.project.selection = [node.id];
      this.afterMutation({ geometry: true, label: 'Готовая деталь' });
      this.viewer.updateSelectionVisuals();
      this.renderAll();
      this.toast('Шпилька M8×30 добавлена', 'success');
      return;
    }

    if (preset === 'nut-m8') {
      const prism = createShapeNode('prism', {
        params: { width: 13, height: 6.5, sides: 6 },
      });
      prism.name = 'Основание гайки';
      prism.color = '#9fb4cf';
      prism.pos = [0, 0, workplane + 3.25];
      const thread = createShapeNode('thread', {
        isHole: true,
        params: {
          diameter: 8,
          pitch: 1.25,
          length: 8.5,
          segments: 48,
          family: 'metric',
          fit: 'internal',
          allowance: 0.35,
        },
      });
      thread.name = 'Резьбовое отверстие M8';
      thread.pos = [0, 0, workplane + 3.25];
      this.project.nodes.push(prism, thread);
      this.project.selection = [prism.id, thread.id];
      const group = createGroupFromSelection(this.project);
      if (!group) {
        this.toast('Не удалось собрать гайку', 'error');
        return;
      }
      group.name = this.uniqueName('Гайка M8');
      this.afterMutation({ geometry: true, label: 'Готовая деталь' });
      this.viewer.updateSelectionVisuals();
      this.renderAll();
      this.toast('Гайка M8 с резьбой добавлена', 'success');
    }
  }

  async addHosePart(partId) {
    const part = HOSE_STL_PARTS.find((item) => item.id === partId);
    if (!part) return;
    const workplane = this.project.workplane;
    try {
      const geometry = await this.busy(`Загружаю ${part.name}…`, async () => {
        this._hoseCache = this._hoseCache || new Map();
        if (this._hoseCache.has(part.id)) return this._hoseCache.get(part.id).clone();
        if (typeof DecompressionStream === 'undefined') {
          throw new Error('Браузер не поддерживает распаковку встроенных STL');
        }
        const binary = atob(part.data);
        const bytes = new Uint8Array(binary.length);
        for (let index = 0; index < binary.length; index += 1) {
          bytes[index] = binary.charCodeAt(index);
        }
        const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
        const buffer = await new Response(stream).arrayBuffer();
        const raw = new STLLoader().parse(buffer);
        const normalized = normalizeImportedGeometry(raw, { scale: 1, yUp: false });
        raw.dispose();
        normalized.computeBoundingBox();
        const box = normalized.boundingBox;
        const center = box.getCenter(new THREE.Vector3());
        normalized.translate(-center.x, -center.y, -box.min.z);
        normalized.computeBoundingBox();
        normalized.computeBoundingSphere();
        this._hoseCache.set(part.id, normalized);
        return normalized.clone();
      });

      if (!geometry) throw new Error('Пустая геометрия');
      const asset = createAsset(geometry, part.name);
      this.assets.set(asset.id, asset);
      const node = createMeshNode(asset.id, this.uniqueName(part.name), {
        color: '#9fb4cf',
      });
      node.pos = [0, 0, workplane];
      this.project.nodes.push(node);
      this.project.selection = [node.id];
      this.afterMutation({ geometry: true, label: 'Готовая деталь STL' });
      this.viewer.updateSelectionVisuals();
      this.renderAll();
      const size = asset.geometry.boundingBox.getSize(new THREE.Vector3());
      this.toast(
        `${part.name}: ${fmt(size.x, 1)}×${fmt(size.y, 1)}×${fmt(size.z, 1)} мм`,
        'success',
      );
    } catch (error) {
      console.error(error);
      this.toast(`${part.name}: ${error.message}`, 'error');
    }
  }

  setMode(mode) {
    this.mode = mode;
    this.viewer.setMode(mode);
    this.dom.modeSwitch.querySelectorAll('[data-mode]').forEach((button) => {
      button.classList.toggle('active', button.dataset.mode === mode);
    });
    this.renderInspector();
  }

  toggleFaceMode() {
    this.setFaceMode(!this.faceMode);
  }

  setFaceMode(enabled) {
    this.faceMode = Boolean(enabled);
    if (!this.faceMode) this.faceSelections = [];
    this.viewer.setFaceMode(this.faceMode);
    this.dom.btnFace?.classList.toggle('active', this.faceMode);
    if (this.faceMode) {
      this.dom.viewportHint.innerHTML =
        '<span><b>Клик</b> — выбрать грань</span><span><b>Shift+клик</b> — добавить грань</span><span><b>Esc</b> — выйти</span>';
      this.dom.viewportHint.classList.remove('faded');
    } else {
      this.dom.viewportHint.innerHTML = this._viewportHintHTML;
      this.viewer.clearFaceHighlight();
    }
    this.renderInspector();
    this.renderStatus();
  }

  toggleMeasure(force = null) {
    const active = force === null ? !this.viewer.measureMode : Boolean(force);
    this.viewer.setMeasureMode(active);
    document.getElementById('btn-measure')?.classList.toggle('active', active);
    if (active) this.toast('Линейка: кликните две точки на модели или столе', 'info');
  }

  toggleTabletPanel(side) {
    if (!window.matchMedia('(max-width: 980px)').matches) return;
    const left = document.getElementById('left-panel');
    const right = document.getElementById('right-panel');
    const backdrop = document.getElementById('panel-backdrop');
    if (!left || !right || !backdrop) return;
    const target = side === 'left' ? left : right;
    const open = !target.classList.contains('open');
    left.classList.remove('open');
    right.classList.remove('open');
    if (open) target.classList.add('open');
    backdrop.classList.toggle('open', open);
    document.querySelectorAll('[data-panel-toggle]').forEach((button) => {
      button.classList.toggle('active', open && button.dataset.panelToggle === side);
    });
  }

  closeTabletPanels() {
    const left = document.getElementById('left-panel');
    const right = document.getElementById('right-panel');
    const backdrop = document.getElementById('panel-backdrop');
    const wasOpen = Boolean(left?.classList.contains('open') || right?.classList.contains('open'));
    left?.classList.remove('open');
    right?.classList.remove('open');
    backdrop?.classList.remove('open');
    document.querySelectorAll('[data-panel-toggle]').forEach((button) => {
      button.classList.remove('active');
    });
    return wasOpen;
  }

  setFaceSelection(face, nodeId, additive = false) {
    if (!face) return;
    const sameNode =
      this.faceSelections.length === 0 ||
      this.faceSelections.every((item) => item.nodeId === nodeId);
    let next = additive && sameNode ? [...this.faceSelections] : [];
    const duplicate = next.some(
      (item) => item.nodeId === nodeId && item.triangleIndex === face.triangleIndex,
    );
    if (!duplicate) next.push({ ...face, nodeId });
    this.faceSelections = next;
    this.project.selection = [nodeId];
    const smallest = Math.min(...next.map((item) => item.maxWidth));
    this.chamferWidth = Math.max(0.05, Math.min(this.chamferWidth || 1, smallest));
    this.viewer.updateSelectionVisuals();
    this.viewer.highlightFaces(next);
    this.renderInspector();
    this.renderTree();
    this.renderStatus();
    this.renderCombineButtons();
  }

  clearFaceSelection() {
    this.faceSelections = [];
    this.viewer.clearFaceHighlight();
    this.renderInspector();
    this.renderStatus();
  }

  renderFaceInspector() {
    this.faceSelections = this.faceSelections.filter((face) =>
      this.project.nodes.some((item) => item.id === face.nodeId),
    );
    if (!this.faceSelections.length) {
      this.viewer.clearFaceHighlight();
      this.dom.inspector.innerHTML = `
        <div class="inspector-empty">
          ${icon('face', 34)}
          <strong>Режим граней</strong>
          <p>Кликните по плоской грани. Shift+клик добавляет соседнюю грань — фаска и выдавливание применятся ко всем выбранным.</p>
          <button class="btn tiny" data-action="exit-face" style="margin-top:12px">Выйти из режима</button>
        </div>`;
      return;
    }

    const faces = this.faceSelections;
    const face = faces[0];
    const node = this.project.nodes.find((item) => item.id === face.nodeId);
    const totalArea = faces.reduce((sum, item) => sum + item.area, 0);
    const totalEdges = faces.reduce((sum, item) => sum + item.boundary.length, 0);
    const maxWidth = Math.max(
      0.05,
      Math.min(...faces.map((item) => Number(item.maxWidth) || 1)),
    );
    const width = Math.max(0.01, Math.min(this.chamferWidth || 1, maxWidth));
    const maxAttribute = Number(maxWidth.toFixed(2));
    const widthAttribute = Number(width.toFixed(2));
    const presets = [0.5, 1, 2, 3].filter((value) => value <= maxWidth + 1e-6);
    if (!presets.includes(1) && maxWidth >= 0.1) presets.push(maxWidth);
    const uniquePresets = [...new Set(presets.map((value) => Number(value.toFixed(2))))].sort((a, b) => a - b);

    this.dom.inspector.innerHTML = `
      <div class="obj-title">
        <div class="obj-icon">${icon('face', 18)}</div>
        <div class="meta">
          <strong class="face-title">${faces.length === 1 ? 'Грань' : `Граней: ${faces.length}`}</strong>
          <span class="obj-type">${escapeHtml(node?.name || 'Объект')}</span>
        </div>
        <button class="icon-btn" data-action="exit-face" title="Выйти из режима граней (Esc)">${icon('close')}</button>
      </div>

      <section class="prop-section">
        <div class="prop-heading"><h3>Параметры</h3><span class="prop-note">плоские грани</span></div>
        <div class="info-grid">
          <div class="info-cell"><span>Площадь</span><strong>${fmt(totalArea, 1)} мм²</strong></div>
          <div class="info-cell"><span>Рёбер по контуру</span><strong>${totalEdges}</strong></div>
          <div class="info-cell"><span>Нормаль первой</span><strong>${fmt(face.normal.x, 2)}; ${fmt(face.normal.y, 2)}; ${fmt(face.normal.z, 2)}</strong></div>
          <div class="info-cell"><span>Макс. фаска</span><strong>${fmt(maxWidth, 1)} мм</strong></div>
        </div>
      </section>

      <section class="prop-section">
        <div class="prop-heading"><h3>Фаска по контуру</h3><span class="prop-note">снятие кромки</span></div>
        <div class="chamfer-row">
          <label for="chamfer-width">Ширина</label>
          <div class="input-unit">
            <input id="chamfer-width" type="number" min="0.05" max="${maxAttribute}" step="0.1" value="${widthAttribute}" />
            <span>мм</span>
          </div>
        </div>
        <div class="preset-chips">
          ${uniquePresets
            .map(
              (value) =>
                `<button class="chip ${Math.abs(value - width) < 0.011 ? 'active' : ''}" data-chamfer="${value}">${fmt(value, 1)} мм</button>`,
            )
            .join('')}
        </div>
        <div class="chamfer-row smooth-row">
          <label for="chamfer-smooth">Сглаживание</label>
          <input id="chamfer-smooth" type="range" min="1" max="12" step="1" value="${this.chamferSmooth}" />
          <output>${this.chamferSmooth}</output>
        </div>
        <button class="btn primary wide" data-action="apply-chamfer">${icon('bevel', 15)}Применить фаску${faces.length > 1 ? ` (${faces.length} гр.)` : ''}</button>
        <p class="form-hint">${this.chamferSmooth <= 1 ? '1 — острая 45° фаска.' : `Скругление: ${this.chamferSmooth} сегм.`} Фаска режет кромки всех выбранных граней; результат станет телом-мешем, Ctrl+Z возвращает исходную деталь.</p>
      </section>

      <section class="prop-section">
        <div class="prop-heading"><h3>Выдавливание грани</h3><span class="prop-note">по нормали</span></div>
        <div class="chamfer-row">
          <label for="extrude-distance">Расстояние</label>
          <div class="input-unit">
            <input id="extrude-distance" type="number" min="0.05" step="0.5" value="${Number(this.extrudeDistance.toFixed(2))}" />
            <span>мм</span>
          </div>
        </div>
        <div class="face-action-grid">
          <button class="btn" data-action="extrude-out" title="Добавить материал над гранью">Выдавить</button>
          <button class="btn" data-action="extrude-in" title="Сделать углубление">Вдавить</button>
        </div>
        <p class="form-hint">Выдавливание сохраняет контур и отверстия граней. «Вдавить» делает карман внутрь детали. Операция превращает объект в меш.</p>
      </section>`;
  }

  async chamferFace() {
    const faces = this.faceSelections;
    if (!faces.length) return;
    const node = this.project.nodes.find((item) => item.id === faces[0].nodeId);
    if (!node) return;
    const requested = Math.max(0.01, Number(this.chamferWidth) || 1);
    const { parent } = collectTree(this.project);
    const world = worldMatrix(node, parent, new THREE.Matrix4());
    let worldGeometry = null;
    let result = null;
    let builtList = [];
    let minWidth = Infinity;

    try {
      if (node.type === 'group') {
        const evaluated = evaluateGroupResult(node, this.assets);
        if (!evaluated) throw new Error('Группа пуста');
        worldGeometry = evaluated.geometry.clone().applyMatrix4(world);
      } else {
        const base = getBaseGeometry(node, this.assets);
        if (!base) throw new Error('Нет геометрии объекта');
        worldGeometry = base.clone().applyMatrix4(world);
      }

      await this.busy(faces.length > 1 ? 'Строю фаски…' : 'Строю фаску…', async () => {
        await nextTick();
        result = worldGeometry;
        builtList = faces.map((face) => {
          const width = Math.min(requested, face.maxWidth);
          const built = buildChamferCutters(face, width, this.chamferSmooth);
          minWidth = Math.min(minWidth, built.width);
          return built;
        });
        if (builtList.some((built) => !built.cutters.length)) {
          throw new Error('У выбранной грани не найден замкнутый контур');
        }
        // Все режущие тела применяем одним булевым вычитанием. При
        // последовательных проходах второй резец строился по исходной
        // геометрии и мог срезать уже готовую фаску соседней грани.
        const cutters = builtList.flatMap((built) => built.cutters);
        const next = subtractSolids(result, cutters);
        if (result !== worldGeometry) result.dispose();
        result = next;
      });

      if (!result || triangleCount(result) === 0) {
        throw new Error('Не удалось построить замкнутую фаску');
      }
      const check = inspectModel([result]);
      if (!check.skipped && (check.openEdges > 0 || check.nonManifoldEdges > 0)) {
        throw new Error('Фаска дала разомкнутое или негерметичное тело');
      }
      if (!check.skipped) {
        const baseVolume = meshVolume(worldGeometry);
        if (!(check.volume > 0) || check.volume > baseVolume * 1.01 + 1e-4) {
          throw new Error('Фаска вывернула или увеличила тело');
        }
        if (baseVolume - check.volume < 1e-4) {
          throw new Error('Фаска не сняла материал — уменьшите ширину');
        }
      }

      this.applyFaceResult(node, result, faces.length > 1 ? 'Фаски' : 'Фаска');
      result = null;
      this.toast(
        faces.length > 1
          ? `Фаски на ${faces.length} гранях готовы`
          : requested > minWidth + 0.01
            ? `Ширина уменьшена до ${fmt(minWidth, 1)} мм, фаска готова`
            : `Фаска ${fmt(minWidth, 1)} мм готова`,
        'success',
      );
    } catch (error) {
      console.error(error);
      this.toast(`Фаска не выполнена: ${error.message}`, 'error');
    } finally {
      for (const built of builtList) {
        for (const cutter of built.cutters || []) cutter.dispose();
      }
      if (worldGeometry) worldGeometry.dispose();
      if (result && result !== worldGeometry) result.dispose();
    }
  }

  applyFaceResult(node, result, label) {
    result.computeBoundingBox();
    const center = result.boundingBox.getCenter(new THREE.Vector3());
    result.translate(-center.x, -center.y, -center.z);
    result.computeBoundingBox();
    result.computeBoundingSphere();

    const asset = createAsset(result, node.name);
    this.assets.set(asset.id, asset);
    const replacement = createMeshNode(asset.id, node.name, {
      color: node.color,
      opacity: node.opacity,
      isHole: node.isHole,
      visible: node.visible,
    });
    replacement.pos = [center.x, center.y, center.z];
    replacement.rot = [0, 0, 0];
    replacement.scale = [1, 1, 1];

    const index = this.project.nodes.indexOf(node);
    if (index < 0) throw new Error('Объект не найден в сцене');
    this.project.nodes.splice(index, 1, replacement);
    this.project.selection = [replacement.id];
    this.faceSelections = [];
    this.setFaceMode(false);
    this.afterMutation({ geometry: true, label });
    this.renderAll();
    return asset;
  }

  async extrudeFace(direction = 'out') {
    const faces = this.faceSelections;
    if (!faces.length) return;
    const node = this.project.nodes.find((item) => item.id === faces[0].nodeId);
    if (!node) return;
    const distance = Math.max(0.05, Number(this.extrudeDistance) || 2) * (direction === 'in' ? -1 : 1);
    const { parent } = collectTree(this.project);
    const world = worldMatrix(node, parent, new THREE.Matrix4());
    let worldGeometry = null;
    let result = null;
    let prisms = [];

    try {
      if (node.type === 'group') {
        const evaluated = evaluateGroupResult(node, this.assets);
        if (!evaluated) throw new Error('Группа пуста');
        worldGeometry = evaluated.geometry.clone().applyMatrix4(world);
      } else {
        const base = getBaseGeometry(node, this.assets);
        if (!base) throw new Error('Нет геометрии объекта');
        worldGeometry = base.clone().applyMatrix4(world);
      }

      await this.busy(
        direction === 'in' ? 'Вдавливаю грани…' : 'Выдавливаю грани…',
        async () => {
          await nextTick();
          result = worldGeometry;
          prisms = faces
            .map((face) => buildFacePrism(face, distance))
            .filter(Boolean);
          if (!prisms.length) throw new Error('Нулевое расстояние выдавливания');
          for (const prism of prisms) {
            const next = direction === 'in'
              ? subtractSolids(result, [prism])
              : unionSolids(result, [prism]);
            if (result !== worldGeometry) result.dispose();
            result = next;
          }
        },
      );
      if (!result || triangleCount(result) === 0) {
        throw new Error('Не удалось построить тело');
      }
      this.applyFaceResult(node, result, direction === 'in' ? 'Вдавливание' : 'Выдавливание');
      result = null;
      this.toast(
        direction === 'in'
          ? `Грани вдавлены на ${fmt(Math.abs(distance), 1)} мм`
          : `Грани выдавлены на ${fmt(Math.abs(distance), 1)} мм`,
        'success',
      );
    } catch (error) {
      console.error(error);
      this.toast(`Выдавливание не выполнено: ${error.message}`, 'error');
    } finally {
      for (const prism of prisms) prism.dispose();
      if (worldGeometry) worldGeometry.dispose();
      if (result && result !== worldGeometry) result.dispose();
    }
  }

  setWorkplane(value) {
    const clamped = Number.isFinite(value) ? value : 0;
    this.project.workplane = round(clamped, 2);
    this.dom.workplaneInput.value = this.project.workplane;
    this.viewer.updateWorkplane();
    this.commit('Рабочая плоскость');
    this.renderStatus();
    this.scheduleAutosave();
  }

  duplicateSelection() {
    if (!this.selected.length) return;
    this.cloneSelectionWithAccessories(this.selected, [8, 8, 0]);
    this.afterMutation({ geometry: true, label: 'Дублировать' });
    this.viewer.updateSelectionVisuals();
    this.renderAll();
  }

  cloneSelectionWithAccessories(nodes, offset) {
    const copies = [];
    const cloneById = new Map();
    for (const node of nodes) {
      const copy = cloneNode(node);
      copy.pos = copy.pos.map((value, axis) => value + offset[axis]);
      copies.push(copy);
      cloneById.set(node.id, copy);
    }
    for (const copy of copies) {
      if (copy.accessoryFor && cloneById.has(copy.accessoryFor)) {
        copy.accessoryFor = cloneById.get(copy.accessoryFor).id;
      } else if (copy.accessoryFor) {
        delete copy.accessoryFor;
      }
    }
    const selectedIds = new Set(nodes.map((node) => node.id));
    for (const node of this.project.nodes) {
      const parentCopy = cloneById.get(node.accessoryFor);
      if (!parentCopy || selectedIds.has(node.id)) continue;
      const accessory = cloneNode(node);
      accessory.accessoryFor = parentCopy.id;
      accessory.pos = accessory.pos.map((value, axis) => value + offset[axis]);
      copies.push(accessory);
    }
    this.project.nodes.push(...copies);
    this.project.selection = copies.map((node) => node.id);
    return copies;
  }

  mirrorSelection(axis) {
    const nodes = this.selected;
    if (!nodes.length) {
      this.toast('Сначала выберите объект', 'info');
      return;
    }
    const { parent } = collectTree(this.project);
    const bounds = new THREE.Box3();
    for (const node of nodes) {
      const box = new THREE.Box3();
      nodeBBox(node, parent, this.assets, box);
      bounds.union(box);
    }
    if (bounds.isEmpty()) {
      this.toast('У выбранных объектов нет геометрии', 'info');
      return;
    }
    const center = bounds.getCenter(new THREE.Vector3());
    // Отражение относительно мировой плоскости X=center.x или Y=center.y.
    // Матрица корректно учитывает поворот, вложенность в группы и зеркалит
    // не только позицию, но и ориентацию объекта.
    const reflection = new THREE.Matrix4()
      .makeTranslation(center.x, center.y, center.z)
      .multiply(new THREE.Matrix4().makeScale(axis === 0 ? -1 : 1, axis === 1 ? -1 : 1, 1))
      .multiply(new THREE.Matrix4().makeTranslation(-center.x, -center.y, -center.z));
    const selectedIds = new Set(nodes.map((node) => node.id));
    const hasSelectedAncestor = (node) => {
      let ancestor = parent.get(node.id);
      while (ancestor) {
        if (selectedIds.has(ancestor.id)) return true;
        ancestor = parent.get(ancestor.id);
      }
      return false;
    };
    for (const node of nodes) {
      if (hasSelectedAncestor(node)) continue;
      const parentNode = parent.get(node.id);
      const parentWorld = parentNode
        ? worldMatrix(parentNode, parent, new THREE.Matrix4())
        : new THREE.Matrix4();
      const world = worldMatrix(node, parent, new THREE.Matrix4());
      const reflectedWorld = reflection.clone().multiply(world);
      const local = parentWorld.clone().invert().multiply(reflectedWorld);
      setNodeFromMatrix(node, local);
    }
    this.afterMutation({ geometry: false, label: axis === 0 ? 'Отражение по X' : 'Отражение по Y' });
    this.viewer.updateSelectionVisuals();
    this.renderAll();
  }

  openArrayDialog() {
    if (!this.selected.length) {
      this.toast('Сначала выберите объект', 'info');
      return;
    }
    this.openModal({
      title: 'Линейный массив',
      width: '420px',
      content: `
        <p>Оригиналы останутся на месте. Укажите полное число экземпляров и смещение между ними.</p>
        <div class="field-row"><label for="array-count">Экземпляров</label><input id="array-count" type="number" min="2" max="100" step="1" value="5" /></div>
        <div class="field-row"><label for="array-spacing">Шаг между центрами</label><div class="input-unit"><input id="array-spacing" type="number" min="0.1" step="1" value="10" /><span>мм</span></div></div>
        <div class="field-row"><label for="array-axis">Направление</label><select class="select" id="array-axis"><option value="0">X — горизонталь</option><option value="1">Y — глубина</option><option value="2">Z — высота</option></select></div>`,
      actions: [
        { label: 'Отмена', kind: 'ghost' },
        {
          label: 'Создать массив',
          kind: 'primary',
          onClick: () => {
            const requestedCount = Number(document.getElementById('array-count').value);
            if (!Number.isFinite(requestedCount)) {
              this.toast('Укажите число экземпляров от 2 до 100', 'error');
              return false;
            }
            const count = Math.max(2, Math.min(100, Math.round(requestedCount)));
            const spacing = Number(document.getElementById('array-spacing').value);
            const axis = Number(document.getElementById('array-axis').value);
            if (!Number.isFinite(spacing) || spacing <= 0) {
              this.toast('Шаг массива должен быть больше нуля', 'error');
              return false;
            }
            const originals = [...this.selected];
            const allCopies = [];
            for (let index = 1; index < count; index += 1) {
              allCopies.push(...this.cloneSelectionWithAccessories(originals, [0, 0, 0]));
              const current = allCopies.slice(-this.project.selection.length);
              for (const clone of current) clone.pos[axis] += spacing * index;
            }
            this.project.selection = [...originals.map((node) => node.id), ...allCopies.map((node) => node.id)];
            this.afterMutation({ geometry: true, label: 'Линейный массив' });
            this.viewer.updateSelectionVisuals();
            this.renderAll();
            return true;
          },
        },
      ],
    });
  }

  setDetachableLid(node, enabled) {
    if (!node || !['enclosure', 'jar'].includes(node.kind)) return;
    const existing = this.project.nodes.find((item) => item.accessoryFor === node.id);
    node.params.lidSeparate = enabled;
    if (enabled && !existing) {
      const kind = node.kind === 'jar' ? 'jarLid' : 'enclosureLid';
      const params = node.kind === 'jar'
        ? { radius: node.params.radius, thickness: 2 }
        : {
          width: node.params.width,
          depth: node.params.depth,
          thickness: node.params.wall,
          cornerRadius: node.params.cornerRadius,
          vents: node.params.vents,
          ventDiameter: node.params.ventDiameter,
        };
      const lid = createShapeNode(kind, { params });
      lid.accessoryFor = node.id;
      lid.name = this.uniqueName(node.kind === 'jar' ? 'Крышка банки' : 'Крышка корпуса');
      lid.color = node.color;
      const offset = node.kind === 'jar'
        ? Number(node.params.height) / 2 + 1.1
        : Number(node.params.height) / 2 + Number(node.params.wall) / 2 + 0.4;
      lid.pos = [node.pos[0], node.pos[1], node.pos[2] + offset];
      this.project.nodes.splice(this.project.nodes.indexOf(node) + 1, 0, lid);
    } else if (!enabled && existing) {
      deleteNodes(this.project, [existing.id]);
    }
    this.afterMutation({ geometry: true, label: enabled ? 'Отделить крышку' : 'Объединить крышку' });
    this.viewer.updateSelectionVisuals();
    this.renderAll();
  }

  syncDetachableLid(node) {
    const lid = this.project.nodes.find((item) => item.accessoryFor === node.id);
    if (!lid) return;
    if (node.kind === 'jar') {
      lid.params.radius = node.params.radius;
      lid.pos = [node.pos[0], node.pos[1], node.pos[2] + Number(node.params.height) / 2 + 1.1];
    } else {
      Object.assign(lid.params, {
        width: node.params.width,
        depth: node.params.depth,
        thickness: node.params.wall,
        cornerRadius: node.params.cornerRadius,
        vents: node.params.vents,
        ventDiameter: node.params.ventDiameter,
      });
      lid.pos = [
        node.pos[0],
        node.pos[1],
        node.pos[2] + Number(node.params.height) / 2 + Number(node.params.wall) / 2 + 0.4,
      ];
    }
  }

  openSketchEditor() {
    const node = this.selected[0];
    if (!node || node.kind !== 'sketch') return;
    const params = node.params;
    let layers = sketchLayers(params);
    if (!layers.length) {
      layers = [{
        op: 'union',
        points: [[-20, -12], [20, -12], [20, 12], [-20, 12]],
        radii: [],
      }];
    }
    layers = layers.map((layer) => ({
      op: layer.op || 'union',
      points: layer.points.map((point) => [Number(point[0]), Number(point[1])]),
      radii: layer.points.map((_, index) => Math.max(0, Number(layer.radii?.[index]) || 0)),
    }));
    let activeLayer = 0;
    let selectedPoint = 0;
    let dragging = false;
    let gridStep = Math.max(0.01, Math.min(1, Number(params.gridStep) || 0.5));
    let snapEnabled = params.snapEnabled !== false;
    let measureMode = false;
    let measureStart = null;
    let measureEnd = null;
    let hoverMeasure = null;
    let background = params.background && typeof params.background === 'object'
      ? { ...params.background }
      : null;
    let bgImage = null;
    if (background?.data) {
      bgImage = new Image();
      bgImage.onload = () => draw();
      bgImage.src = background.data;
    }

    const opOptions = [
      ['union', 'Объединить'],
      ['subtract', 'Вычесть'],
      ['intersect', 'Пересечение'],
      ['outer', 'Оставить внешний контур'],
      ['inner', 'Оставить внутренний контур'],
    ];
    const presetButtons = SKETCH_PRESETS.map(
      (preset) => `<button class="btn tiny" data-sketch-preset="${preset.id}">${preset.label}</button>`,
    ).join('');
    const content = `
      <div class="sketch-editor sketch-editor-v2">
        <div class="sketch-drawing">
          <div class="sketch-editor-heading">
            <strong>Контур на плоскости XY</strong>
            <span>Клик — точка · перетаскивание — изменить · Shift не нужен</span>
          </div>
          <div class="sketch-canvas-wrap">
            <canvas id="sketch-editor-canvas" aria-label="Редактор контура скетча"></canvas>
          </div>
          <div class="sketch-tool-row">
            <label class="check-row sketch-check">
              <input type="checkbox" id="sketch-snap" ${snapEnabled ? 'checked' : ''} />
              <span>Привязка к сетке</span>
            </label>
            <label>Сетка <input id="sketch-grid-step" type="number" min="0.01" max="1" step="0.01" value="${gridStep}" /> мм</label>
            <button class="btn tiny" id="sketch-measure">Линейка</button>
            <span id="sketch-measure-label" class="sketch-measure-label">—</span>
          </div>
          <div class="sketch-tool-row">
            <label>Слой <select id="sketch-layer-select" class="select"></select></label>
            <label>Операция <select id="sketch-layer-op" class="select">${opOptions.map(([value, label]) => `<option value="${value}">${label}</option>`).join('')}</select></label>
            <button class="btn tiny" id="sketch-add-layer">+ Слой</button>
            <button class="btn tiny" id="sketch-delete-layer">Удалить слой</button>
          </div>
          <div class="sketch-point-editor">
            <span id="sketch-point-label">Точка 1</span>
            <label>X <input type="number" step="0.01" data-sketch-axis="0" /></label>
            <label>Y <input type="number" step="0.01" data-sketch-axis="1" /></label>
            <label>Скругление <input type="number" id="sketch-radius" min="0" step="0.5" /></label>
            <span class="sketch-radius-presets">
              ${[0, 1, 2, 5, 10].map((value) => `<button class="chip" data-sketch-radius="${value}">${value}</button>`).join('')}
            </span>
          </div>
          <div class="sketch-editor-tools">
            <button class="btn tiny" data-sketch-reset>Прямоугольник 40 × 24</button>
            <button class="btn tiny" data-sketch-delete>Удалить точку</button>
            <button class="btn tiny" data-sketch-clear>Очистить слой</button>
          </div>
        </div>
        <div class="sketch-preview-pane">
          <div class="sketch-editor-heading">
            <strong>Предпросмотр</strong>
            <span>${node.params.operation === 'revolve' ? 'Revolve' : 'Extrude'} · булевы операции 2D</span>
          </div>
          <canvas id="sketch-preview-canvas" aria-label="Предпросмотр скетча"></canvas>
          <p id="sketch-info">Слоёв: ${layers.length}</p>
          <p class="form-hint">Каждый пресет добавляет новый слой. Для отверстия выберите слой и операцию «Вычесть». «Внутренний контур» оставляет отверстия текущего профиля; форма нового слоя для этой операции не используется. Скругление в точке — квадратичная кривая Безье.</p>
          <div class="sketch-tools-divider">Пресеты</div>
          <div class="sketch-preset-bar">${presetButtons}</div>
          <div class="sketch-tools-divider">Фон</div>
          <div class="sketch-bg-row">
            <button class="btn tiny" id="sketch-bg-upload">Фоновое изображение…</button>
            <input id="sketch-bg-file" type="file" accept="image/*" hidden />
            <label>Ширина <input id="sketch-bg-width" type="number" min="1" step="1" value="${Number(background?.width) || 80}" /> мм</label>
            <label>X <input id="sketch-bg-x" type="number" step="1" value="${Number(background?.x) || 0}" /></label>
            <label>Y <input id="sketch-bg-y" type="number" step="1" value="${Number(background?.y) || 0}" /></label>
            <label>Прозрачность <input id="sketch-bg-opacity" type="range" min="5" max="90" step="5" value="${Math.round((Number(background?.opacity) || 0.45) * 100)}" /></label>
            <label class="check-row"><input id="sketch-bg-visible" type="checkbox" ${background?.visible !== false ? 'checked' : ''} /> Показать</label>
            <button class="btn tiny" id="sketch-bg-clear">Убрать фон</button>
          </div>
        </div>
      </div>`;

    this.openModal({
      title: 'Редактор скетча',
      width: 'min(1420px, calc(100vw - 20px))',
      content,
      actions: [
        { label: 'Отмена', kind: 'ghost' },
        {
          label: 'Применить скетч',
          kind: 'primary',
          onClick: () => {
            const usable = layers.filter((layer) => layer.points.length >= 3);
            if (!usable.length) {
              this.toast('Нужен хотя бы один замкнутый контур из трёх точек', 'error');
              return false;
            }
            if (node.params.operation === 'revolve' && usable.length > 1) {
              this.toast('Revolve поддерживает один контур — удалите лишние слои', 'error');
              return false;
            }
            const previous = {
              profile: node.params.profile,
              points: node.params.points,
              layers: node.params.layers,
              gridStep: node.params.gridStep,
              snapEnabled: node.params.snapEnabled,
              background: node.params.background,
            };
            node.params.profile = 'layers';
            node.params.layers = usable.map((layer) => ({
              op: layer.op,
              points: layer.points.map((point) => point.map((value) => round(value, 3))),
              radii: layer.points.map((_, index) => round(Number(layer.radii[index]) || 0, 2)),
            }));
            node.params.points = usable[activeLayer]?.points
              .map((point) => point.map((value) => round(value, 3)).join(','))
              .join('\n') || '';
            node.params.gridStep = gridStep;
            node.params.snapEnabled = snapEnabled;
            node.params.background = background;
            try {
              getBaseGeometry(node, this.assets);
            } catch (error) {
              Object.assign(node.params, previous);
              this.toast(`Скетч не принят: ${error.message}`, 'error');
              return false;
            }
            this.afterMutation({ geometry: true, label: 'Редактирование скетча' });
            this.renderAll();
            return true;
          },
        },
      ],
    });

    const canvas = this.dom.modalBody.querySelector('#sketch-editor-canvas');
    const preview = this.dom.modalBody.querySelector('#sketch-preview-canvas');
    const pointLabel = this.dom.modalBody.querySelector('#sketch-point-label');
    const layerSelect = this.dom.modalBody.querySelector('#sketch-layer-select');
    const opSelect = this.dom.modalBody.querySelector('#sketch-layer-op');
    const radiusInput = this.dom.modalBody.querySelector('#sketch-radius');
    const measureLabel = this.dom.modalBody.querySelector('#sketch-measure-label');
    const info = this.dom.modalBody.querySelector('#sketch-info');
    const measureButton = this.dom.modalBody.querySelector('#sketch-measure');

    const active = () => layers[activeLayer];
    const clampSelection = () => {
      if (activeLayer >= layers.length) activeLayer = layers.length - 1;
      if (activeLayer < 0) activeLayer = 0;
      const count = active()?.points.length || 0;
      if (selectedPoint >= count) selectedPoint = Math.max(0, count - 1);
    };
    const resizeCanvas = (element) => {
      const rect = element.getBoundingClientRect();
      const dpr = window.devicePixelRatio || 1;
      element.width = Math.max(1, Math.round(rect.width * dpr));
      element.height = Math.max(1, Math.round(rect.height * dpr));
      const context = element.getContext('2d');
      context.setTransform(dpr, 0, 0, dpr, 0, 0);
      return { context, width: rect.width, height: rect.height };
    };
    const view = (width, height) => {
      const all = layers.flatMap((layer) => layer.points);
      const xs = all.map((point) => point[0]);
      const ys = all.map((point) => point[1]);
      let minX = xs.length ? Math.min(...xs) : -20;
      let maxX = xs.length ? Math.max(...xs) : 20;
      let minY = ys.length ? Math.min(...ys) : -12;
      let maxY = ys.length ? Math.max(...ys) : 12;
      if (background?.width) {
        const half = background.width / 2;
        minX = Math.min(minX, (background.x || 0) - half);
        maxX = Math.max(maxX, (background.x || 0) + half);
      }
      const rangeX = Math.max(20, maxX - minX);
      const rangeY = Math.max(12, maxY - minY);
      const scale = Math.min((width - 56) / rangeX, (height - 56) / rangeY);
      return {
        scale,
        minX,
        maxX,
        minY,
        maxY,
        cx: (minX + maxX) / 2,
        cy: (minY + maxY) / 2,
        centerX: width / 2,
        centerY: height / 2,
      };
    };
    let currentView = null;
    const toCanvas = (point, frame = currentView) => [
      frame.centerX + (point[0] - frame.cx) * frame.scale,
      frame.centerY - (point[1] - frame.cy) * frame.scale,
    ];
    const snap = (point) => {
      if (!snapEnabled) return point;
      return [
        Math.round(point[0] / gridStep) * gridStep,
        Math.round(point[1] / gridStep) * gridStep,
      ];
    };
    const worldPoint = (event, preferVertices = false) => {
      const rect = canvas.getBoundingClientRect();
      const frame = view(rect.width, rect.height);
      currentView = frame;
      const raw = [
        (event.clientX - rect.left - frame.centerX) / frame.scale + frame.cx,
        -(event.clientY - rect.top - frame.centerY) / frame.scale + frame.cy,
      ];
      if (preferVertices) {
        let nearest = null;
        let nearestDistance = 13;
        for (const layer of layers) {
          for (const point of layer.points) {
            const distance = Math.hypot(
              (point[0] - raw[0]) * frame.scale,
              (point[1] - raw[1]) * frame.scale,
            );
            if (distance < nearestDistance) {
              nearestDistance = distance;
              nearest = point;
            }
          }
        }
        if (nearest) return [nearest[0], nearest[1]];
      }
      return snap(raw);
    };

    const drawScaleBar = (ctx, frame, width, height) => {
      const candidates = [0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 50];
      const target = 82;
      let mm = candidates[candidates.length - 1];
      for (const candidate of candidates) {
        if (candidate * frame.scale >= target) {
          mm = candidate;
          break;
        }
      }
      const px = mm * frame.scale;
      ctx.save();
      ctx.strokeStyle = '#8b95a9';
      ctx.fillStyle = '#8b95a9';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(18, height - 18);
      ctx.lineTo(18 + px, height - 18);
      ctx.moveTo(18, height - 23);
      ctx.lineTo(18, height - 13);
      ctx.moveTo(18 + px, height - 23);
      ctx.lineTo(18 + px, height - 13);
      ctx.stroke();
      ctx.font = '10px Segoe UI, sans-serif';
      ctx.fillText(`${mm} мм`, 18, height - 27);
      ctx.restore();
    };

    const draw = () => {
      if (!canvas) return;
      const frame = resizeCanvas(canvas);
      const ctx = frame.context;
      const { width, height } = frame;
      const v = view(width, height);
      currentView = v;
      ctx.fillStyle = '#111722';
      ctx.fillRect(0, 0, width, height);
      if (background?.data && bgImage?.complete && background.visible !== false) {
        const bgWidth = Math.max(1, Number(background.width) || 80);
        const bgHeight = bgWidth * (bgImage.height / Math.max(1, bgImage.width));
        const [left, top] = toCanvas([
          (Number(background.x) || 0) - bgWidth / 2,
          (Number(background.y) || 0) + bgHeight / 2,
        ], v);
        ctx.save();
        ctx.globalAlpha = Math.max(0.05, Math.min(0.9, Number(background.opacity) || 0.45));
        ctx.drawImage(bgImage, left, top, bgWidth * v.scale, bgHeight * v.scale);
        ctx.restore();
      }
      const visibleStep = (() => {
        let mm = Math.max(0.01, gridStep);
        while (mm * v.scale < 8) mm *= 2;
        return mm;
      })();
      const leftWorld = v.cx - v.centerX / v.scale;
      const rightWorld = v.cx + (width - v.centerX) / v.scale;
      const bottomWorld = v.cy - (height - v.centerY) / v.scale;
      const topWorld = v.cy + v.centerY / v.scale;
      ctx.lineWidth = 1;
      for (let x = Math.floor(leftWorld / visibleStep) * visibleStep; x <= rightWorld; x += visibleStep) {
        const px = toCanvas([x, 0], v)[0];
        const major = Math.abs(x / visibleStep) % 5 < 1e-6;
        ctx.strokeStyle = major ? '#344052' : '#252e3b';
        ctx.beginPath();
        ctx.moveTo(px, 0);
        ctx.lineTo(px, height);
        ctx.stroke();
      }
      for (let y = Math.floor(bottomWorld / visibleStep) * visibleStep; y <= topWorld; y += visibleStep) {
        const py = toCanvas([0, y], v)[1];
        const major = Math.abs(y / visibleStep) % 5 < 1e-6;
        ctx.strokeStyle = major ? '#344052' : '#252e3b';
        ctx.beginPath();
        ctx.moveTo(0, py);
        ctx.lineTo(width, py);
        ctx.stroke();
      }
      ctx.strokeStyle = '#60718a';
      ctx.beginPath();
      ctx.moveTo(0, toCanvas([0, 0], v)[1]);
      ctx.lineTo(width, toCanvas([0, 0], v)[1]);
      ctx.moveTo(toCanvas([0, 0], v)[0], 0);
      ctx.lineTo(toCanvas([0, 0], v)[0], height);
      ctx.stroke();

      const drawLayer = (layer, index) => {
        const contour = roundedContour(layer.points, layer.radii, 6);
        if (contour.length < 3) return;
        const isActive = index === activeLayer;
        const isSubtract = layer.op === 'subtract' || layer.op === 'inner';
        ctx.beginPath();
        contour.forEach((point, pointIndex) => {
          const [x, y] = toCanvas(point, v);
          if (!pointIndex) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        });
        ctx.closePath();
        ctx.fillStyle = isActive
          ? (isSubtract ? 'rgba(235, 105, 105, 0.2)' : 'rgba(255, 138, 61, 0.16)')
          : (isSubtract ? 'rgba(235, 105, 105, 0.08)' : 'rgba(86, 199, 180, 0.06)');
        ctx.fill();
        ctx.strokeStyle = isActive ? (isSubtract ? '#ef8d8d' : '#ff9b55') : '#63768d';
        ctx.lineWidth = isActive ? 2 : 1.2;
        ctx.stroke();
        if (!isActive) return;
        layer.points.forEach((point, pointIndex) => {
          const [x, y] = toCanvas(point, v);
          ctx.beginPath();
          ctx.arc(x, y, pointIndex === selectedPoint ? 6 : 4.5, 0, Math.PI * 2);
          ctx.fillStyle = pointIndex === selectedPoint ? '#ffffff' : '#4cc9b0';
          ctx.fill();
          ctx.strokeStyle = '#111722';
          ctx.lineWidth = 1.5;
          ctx.stroke();
          ctx.fillStyle = '#e9ecf2';
          ctx.font = '10px Segoe UI, sans-serif';
          ctx.fillText(String(pointIndex + 1), x + 7, y - 7);
        });
      };
      layers.forEach((layer, index) => {
        if (index !== activeLayer) drawLayer(layer, index);
      });
      if (layers[activeLayer]) drawLayer(layers[activeLayer], activeLayer);

      if (measureMode && measureStart) {
        const end = measureEnd || hoverMeasure;
        if (end) {
          const a = toCanvas(measureStart, v);
          const b = toCanvas(end, v);
          ctx.strokeStyle = '#8fe3d3';
          ctx.lineWidth = 1.5;
          ctx.setLineDash([5, 4]);
          ctx.beginPath();
          ctx.moveTo(...a);
          ctx.lineTo(...b);
          ctx.stroke();
          ctx.setLineDash([]);
          for (const point of [a, b]) {
            ctx.beginPath();
            ctx.arc(point[0], point[1], 3.5, 0, Math.PI * 2);
            ctx.fillStyle = '#8fe3d3';
            ctx.fill();
          }
          const length = Math.hypot(end[0] - measureStart[0], end[1] - measureStart[1]);
          const mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2 - 10];
          const text = `${length.toFixed(2)} мм`;
          ctx.font = '600 11px Segoe UI, sans-serif';
          const metrics = ctx.measureText(text);
          ctx.fillStyle = 'rgba(10, 15, 22, 0.88)';
          ctx.fillRect(mid[0] - metrics.width / 2 - 6, mid[1] - 12, metrics.width + 12, 18);
          ctx.fillStyle = '#8fe3d3';
          ctx.fillText(text, mid[0] - metrics.width / 2, mid[1] + 1);
          if (measureLabel) measureLabel.textContent = text;
        } else if (measureLabel) {
          measureLabel.textContent = 'выберите вторую точку';
        }
      } else if (measureLabel) {
        measureLabel.textContent = '—';
      }
      drawScaleBar(ctx, v, width, height);

      const count = active()?.points.length || 0;
      if (pointLabel) {
        pointLabel.textContent = count
          ? `Точка ${Math.min(selectedPoint + 1, count)} из ${count}`
          : 'Нет выбранной точки';
      }
      this.dom.modalBody.querySelectorAll('[data-sketch-axis]').forEach((input) => {
        const point = active()?.points[selectedPoint];
        if (document.activeElement !== input && point) {
          input.value = round(point[Number(input.dataset.sketchAxis)], 3);
        }
      });
      if (radiusInput) {
        radiusInput.value = round(Number(active()?.radii?.[selectedPoint]) || 0, 2);
      }
      this.drawSketchPreview(preview, layers, node);
      if (info) {
        try {
          const polygons = resolveSketchPolygons(layers);
          info.textContent = `Слоёв: ${layers.length} · итоговых контуров: ${polygons.length} · точек в слое: ${count}`;
        } catch (error) {
          info.textContent = `Ошибка булевой операции: ${error.message}`;
        }
      }
    };

    const updateLayerControls = () => {
      if (!layerSelect) return;
      layerSelect.innerHTML = layers
        .map((layer, index) => `<option value="${index}" ${index === activeLayer ? 'selected' : ''}>Слой ${index + 1} · ${(opOptions.find(([value]) => value === layer.op) || [, layer.op])[1]}</option>`)
        .join('');
      opSelect.value = active()?.op || 'union';
      clampSelection();
    };

    canvas.addEventListener('pointerdown', (event) => {
      const point = worldPoint(event, measureMode);
      const frame = currentView;
      if (measureMode) {
        if (!measureStart || measureEnd) {
          measureStart = point;
          measureEnd = null;
        } else {
          measureEnd = point;
        }
        draw();
        return;
      }
      const activePoints = active()?.points || [];
      const hit = activePoints.findIndex((item) =>
        Math.hypot(item[0] - point[0], item[1] - point[1]) * frame.scale < 12);
      if (hit < 0) {
        activePoints.push(point);
        active().radii[activePoints.length - 1] = 0;
        selectedPoint = activePoints.length - 1;
      } else {
        selectedPoint = hit;
        dragging = true;
        canvas.setPointerCapture(event.pointerId);
      }
      updateLayerControls();
      draw();
    });
    canvas.addEventListener('pointermove', (event) => {
      if (measureMode) {
        hoverMeasure = worldPoint(event, true);
        draw();
        return;
      }
      if (!dragging) return;
      const point = worldPoint(event);
      if (active()?.points[selectedPoint]) {
        active().points[selectedPoint] = point;
        draw();
      }
    });
    canvas.addEventListener('pointerup', () => { dragging = false; });
    canvas.addEventListener('pointerleave', () => {
      if (!dragging) hoverMeasure = null;
    });

    layerSelect.addEventListener('change', () => {
      activeLayer = Number(layerSelect.value) || 0;
      selectedPoint = 0;
      updateLayerControls();
      draw();
    });
    opSelect.addEventListener('change', () => {
      if (!active()) return;
      active().op = opSelect.value;
      updateLayerControls();
      draw();
    });
    this.dom.modalBody.querySelectorAll('[data-sketch-axis]').forEach((input) => {
      input.addEventListener('change', () => {
        const point = active()?.points[selectedPoint];
        if (!point) return;
        const value = Number(input.value);
        if (!Number.isFinite(value)) return;
        point[Number(input.dataset.sketchAxis)] = value;
        draw();
      });
    });
    radiusInput?.addEventListener('change', () => {
      if (!active()?.points[selectedPoint]) return;
      active().radii[selectedPoint] = Math.max(0, Number(radiusInput.value) || 0);
      draw();
    });
    this.dom.modalBody.querySelectorAll('[data-sketch-radius]').forEach((button) => {
      button.addEventListener('click', () => {
        if (!active()?.points[selectedPoint]) return;
        active().radii[selectedPoint] = Number(button.dataset.sketchRadius) || 0;
        draw();
      });
    });

    this.dom.modalBody.querySelectorAll('[data-sketch-preset]').forEach((button) => {
      button.addEventListener('click', () => {
        const preset = createSketchPreset(button.dataset.sketchPreset);
        if (!preset) return;
        layers.push(preset);
        activeLayer = layers.length - 1;
        selectedPoint = 0;
        updateLayerControls();
        draw();
      });
    });
    this.dom.modalBody.querySelector('#sketch-add-layer').addEventListener('click', () => {
      layers.push({
        op: 'union',
        points: [[-8, -6], [8, -6], [8, 6], [-8, 6]],
        radii: [],
      });
      activeLayer = layers.length - 1;
      selectedPoint = 0;
      updateLayerControls();
      draw();
    });
    this.dom.modalBody.querySelector('#sketch-delete-layer').addEventListener('click', () => {
      if (layers.length <= 1) {
        this.toast('Оставьте хотя бы один слой', 'info');
        return;
      }
      layers.splice(activeLayer, 1);
      activeLayer = Math.max(0, Math.min(activeLayer, layers.length - 1));
      selectedPoint = 0;
      updateLayerControls();
      draw();
    });
    this.dom.modalBody.querySelector('[data-sketch-reset]').addEventListener('click', () => {
      if (!active()) return;
      active().points = [[-20, -12], [20, -12], [20, 12], [-20, 12]];
      active().radii = [0, 0, 0, 0];
      active().op = active().op || 'union';
      selectedPoint = 0;
      updateLayerControls();
      draw();
    });
    this.dom.modalBody.querySelector('[data-sketch-delete]').addEventListener('click', () => {
      if (!active() || active().points.length <= 3) {
        this.toast('В контуре должно остаться не менее трёх точек', 'info');
        return;
      }
      active().points.splice(selectedPoint, 1);
      active().radii.splice(selectedPoint, 1);
      selectedPoint = Math.min(selectedPoint, active().points.length - 1);
      draw();
    });
    this.dom.modalBody.querySelector('[data-sketch-clear]').addEventListener('click', () => {
      if (!active()) return;
      active().points = [];
      active().radii = [];
      selectedPoint = 0;
      updateLayerControls();
      draw();
    });

    this.dom.modalBody.querySelector('#sketch-snap').addEventListener('change', (event) => {
      snapEnabled = event.target.checked;
      draw();
    });
    this.dom.modalBody.querySelector('#sketch-grid-step').addEventListener('change', (event) => {
      gridStep = Math.max(0.01, Math.min(1, Number(event.target.value) || 0.5));
      event.target.value = gridStep;
      draw();
    });
    measureButton.addEventListener('click', () => {
      measureMode = !measureMode;
      measureStart = null;
      measureEnd = null;
      hoverMeasure = null;
      measureButton.classList.toggle('active', measureMode);
      draw();
    });

    const bgFile = this.dom.modalBody.querySelector('#sketch-bg-file');
    this.dom.modalBody.querySelector('#sketch-bg-upload').addEventListener('click', () => bgFile.click());
    bgFile.addEventListener('change', () => {
      const file = bgFile.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        background = {
          data: String(reader.result),
          width: Number(this.dom.modalBody.querySelector('#sketch-bg-width').value) || 80,
          opacity: 0.45,
          x: 0,
          y: 0,
          visible: true,
        };
        bgImage = new Image();
        bgImage.onload = () => draw();
        bgImage.src = background.data;
        this.dom.modalBody.querySelector('#sketch-bg-visible').checked = true;
        this.dom.modalBody.querySelector('#sketch-bg-opacity').value = '45';
        draw();
      };
      reader.readAsDataURL(file);
      bgFile.value = '';
    });
    const bgWidthInput = this.dom.modalBody.querySelector('#sketch-bg-width');
    bgWidthInput.addEventListener('change', () => {
      if (!background) return;
      background.width = Math.max(1, Number(bgWidthInput.value) || 80);
      draw();
    });
    const bgXInput = this.dom.modalBody.querySelector('#sketch-bg-x');
    const bgYInput = this.dom.modalBody.querySelector('#sketch-bg-y');
    bgXInput.addEventListener('change', () => {
      if (!background) return;
      background.x = Number(bgXInput.value) || 0;
      draw();
    });
    bgYInput.addEventListener('change', () => {
      if (!background) return;
      background.y = Number(bgYInput.value) || 0;
      draw();
    });
    this.dom.modalBody.querySelector('#sketch-bg-opacity').addEventListener('input', (event) => {
      if (!background) return;
      background.opacity = Math.max(0.05, Math.min(0.9, Number(event.target.value) / 100));
      draw();
    });
    this.dom.modalBody.querySelector('#sketch-bg-visible').addEventListener('change', (event) => {
      if (!background) return;
      background.visible = event.target.checked;
      draw();
    });
    this.dom.modalBody.querySelector('#sketch-bg-clear').addEventListener('click', () => {
      background = null;
      bgImage = null;
      draw();
    });

    updateLayerControls();
    requestAnimationFrame(draw);
  }

  drawSketchPreview(canvas, layers, node) {
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.max(1, Math.round(rect.width * dpr));
    canvas.height = Math.max(1, Math.round(rect.height * dpr));
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#111722';
    ctx.fillRect(0, 0, rect.width, rect.height);
    let polygons = [];
    try {
      polygons = resolveSketchPolygons(layers);
    } catch (error) {
      ctx.fillStyle = '#ef8d8d';
      ctx.font = '12px Segoe UI, sans-serif';
      ctx.fillText(error.message, 16, 28);
      return;
    }
    if (!polygons.length) {
      ctx.fillStyle = '#8b95a9';
      ctx.font = '12px Segoe UI, sans-serif';
      ctx.fillText('Итоговый контур пуст', 16, 28);
      return;
    }
    const bounds = polygonBounds(polygons);
    const height = Math.max(1, Number(node.params.height) || 10);
    const scale = Math.min(
      (rect.width * 0.56) / Math.max(1, bounds.width),
      (rect.height * 0.56) / Math.max(1, bounds.height),
    );
    const centerX = rect.width / 2;
    const centerY = rect.height / 2 + 10;
    const depth = Math.max(8, Math.min(34, height * 0.9));
    const project = ([x, y], back = false) => [
      centerX + (x - (bounds.minX + bounds.maxX) / 2) * scale + (back ? depth : 0),
      centerY - (y - (bounds.minY + bounds.maxY) / 2) * scale + (back ? -depth : depth),
    ];
    const path = (polygon, back = false) => {
      ctx.beginPath();
      for (const ring of polygon) {
        ring.forEach((point, index) => {
          const [x, y] = project(point, back);
          if (!index) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        });
        ctx.closePath();
      }
    };
    for (const polygon of polygons) {
      path(polygon, true);
      ctx.fillStyle = '#2c3545';
      ctx.fill('evenodd');
    }
    for (const polygon of polygons) {
      for (const ring of polygon) {
        for (let index = 0; index < ring.length; index += 1) {
          const a = project(ring[index]);
          const b = project(ring[(index + 1) % ring.length]);
          const c = project(ring[(index + 1) % ring.length], true);
          const d = project(ring[index], true);
          ctx.beginPath();
          ctx.moveTo(...a);
          ctx.lineTo(...b);
          ctx.lineTo(...c);
          ctx.lineTo(...d);
          ctx.closePath();
          ctx.fillStyle = '#3a4558';
          ctx.fill();
        }
      }
    }
    for (const polygon of polygons) {
      path(polygon, false);
      ctx.fillStyle = node.params.operation === 'revolve' ? '#7a5a3e' : '#6d4a36';
      ctx.fill('evenodd');
      ctx.strokeStyle = '#ff9b55';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
    ctx.fillStyle = '#8b95a9';
    ctx.font = '10px Segoe UI, sans-serif';
    ctx.fillText(
      node.params.operation === 'revolve' ? 'Профиль для вращения' : 'Итоговый контур для выдавливания',
      14,
      rect.height - 14,
    );
  }


  copySelection() {
    if (!this.selected.length) return;
    this.clipboard = this.selected.map((node) => cloneNode(node));
    this.toast(`Скопировано: ${this.clipboard.length}`, 'success');
  }

  pasteClipboard() {
    if (!this.clipboard?.length) return;
    insertNodes(this.project, this.clipboard, [12, 12, 0]);
    this.afterMutation({ geometry: true, label: 'Вставить' });
    this.viewer.updateSelectionVisuals();
    this.renderAll();
  }

  deleteSelection() {
    if (!this.selected.length) return;
    const selectedIds = new Set(this.project.selection);
    for (const node of this.project.nodes) {
      if (selectedIds.has(node.accessoryFor)) selectedIds.add(node.id);
    }
    deleteNodes(this.project, [...selectedIds]);
    this.afterMutation({ geometry: true, label: 'Удалить' });
    this.viewer.updateSelectionVisuals();
    this.renderAll();
  }

  groupSelection() {
    if (this.selected.length < 2) {
      this.toast('Выберите минимум два объекта', 'info');
      return;
    }
    const group = createGroupFromSelection(this.project);
    if (!group) return;
    this.afterMutation({ geometry: true, label: 'Группировка' });
    this.viewer.updateSelectionVisuals();
    this.renderAll();
    this.toast('Объекты сгруппированы: отверстия вычтены из деталей', 'success');
  }

  ungroupSelection() {
    const groups = this.selected.filter((node) => node.type === 'group');
    if (!groups.length) {
      this.toast('Выберите группу', 'info');
      return;
    }
    const promoted = [];
    for (const group of groups) {
      const children = ungroupNode(this.project, group);
      promoted.push(...children);
    }
    if (!promoted.length) return;
    this.project.selection = promoted.map((node) => node.id);
    this.afterMutation({ geometry: true, label: 'Разгруппировать' });
    this.viewer.updateSelectionVisuals();
    this.renderAll();
  }

  toggleHole() {
    const nodes = this.selected;
    if (!nodes.length) return;
    const target = !nodes.every((node) => node.isHole);
    for (const node of nodes) node.isHole = target;
    this.afterMutation({ geometry: true, label: target ? 'Сделать отверстием' : 'Сделать деталью' });
    this.renderAll();
  }

  setColor(color) {
    const nodes = this.selected;
    if (!nodes.length) return;
    for (const node of nodes) node.color = color;
    this.afterMutation({ geometry: false, label: 'Цвет' });
    this.renderInspector();
  }

  align(axis, mode) {
    if (alignSelection(this.project, axis, mode)) {
      this.afterMutation({ geometry: false, label: 'Выравнивание' });
      this.renderInspector();
    }
  }

  dropSelection() {
    if (!this.selected.length) return;
    if (dropToWorkplane(this.project, this.project.selection)) {
      this.afterMutation({ geometry: false, label: 'Опустить на плоскость' });
      this.renderInspector();
    }
  }

  centerSelection() {
    if (!this.selected.length) return;
    if (centerOnBed(this.project, this.project.selection)) {
      this.afterMutation({ geometry: false, label: 'Центрировать' });
      this.renderInspector();
    }
  }

  onLiveTransform() {
    const node = this.selected[0];
    if (!node || this.selected.length !== 1) return;
    const inputs = this.dom.inspector.querySelectorAll('[data-transform]');
    for (const input of inputs) {
      if (document.activeElement === input) continue;
      const kind = input.dataset.transform;
      const axis = Number(input.dataset.axis);
      if (kind === 'pos') input.value = round(node.pos[axis], 2);
      else if (kind === 'rot') input.value = round(node.rot[axis], 1);
      else if (kind === 'scale') input.value = round(node.scale[axis] * 100, 1);
    }
  }

  finishGesture() {
    this.commit('Преобразование');
    this.renderInspector();
    this.renderStatus();
    this.markSaved();
    this.scheduleAutosave();
  }

  /* ───────────────────────────── события инспектора ───────────────────────────── */

  onInspectorClick(event) {
    const chamferChip = event.target.closest('[data-chamfer]');
    if (chamferChip) {
      this.chamferWidth = Number(chamferChip.dataset.chamfer) || 1;
      this.renderFaceInspector();
      return;
    }
    const preset = event.target.closest('[data-thread-preset]');
    if (preset) {
      this.applyThreadPreset(preset.dataset.threadPreset);
      return;
    }
    const rotate = event.target.closest('[data-rotate-by]');
    if (rotate) {
      this.rotateSelection(Number(rotate.dataset.rotateBy));
      return;
    }
    const actionButton = event.target.closest('[data-action]');
    if (actionButton) {
      this.handleAction(actionButton.dataset.action);
      return;
    }
    if (event.target.closest('[data-open-sketch-editor]')) {
      this.openSketchEditor();
      return;
    }
    const colorButton = event.target.closest('[data-color]');
    if (colorButton) {
      this.setColor(colorButton.dataset.color);
      return;
    }
    const alignButton = event.target.closest('[data-align]');
    if (alignButton) {
      const [axis, mode] = alignButton.dataset.align.split(':');
      this.align(axis, mode);
    }
  }

  applyThreadPreset(label) {
    const node = this.selected[0];
    if (!node || node.kind !== 'thread') return;
    const preset = THREAD_PRESETS.find((item) => item.label === label);
    if (!preset) return;
    node.params.diameter = preset.diameter;
    node.params.pitch = preset.pitch;
    node.params.family = preset.family || 'metric';
    bumpCsg();
    this.viewer.sync();
    this.commit(`Резьба ${preset.label}`);
    this.renderInspector();
    this.renderStatus();
    this.markSaved();
    this.scheduleAutosave();
  }

  handleAction(action) {
    switch (action) {
      case 'duplicate':
        this.duplicateSelection();
        break;
      case 'delete':
        this.deleteSelection();
        break;
      case 'drop':
        this.dropSelection();
        break;
      case 'center':
        this.centerSelection();
        break;
      case 'group':
        this.groupSelection();
        break;
      case 'ungroup':
        this.ungroupSelection();
        break;
      case 'hole':
        this.toggleHole();
        break;
      case 'copy':
        this.copySelection();
        break;
      case 'paste':
        this.pasteClipboard();
        break;
      case 'apply-chamfer':
        this.chamferFace();
        break;
      case 'extrude-out':
        this.extrudeFace('out');
        break;
      case 'extrude-in':
        this.extrudeFace('in');
        break;
      case 'exit-face':
        this.setFaceMode(false);
        break;
      default:
        break;
    }
  }

  onInspectorChange(event) {
    const input = event.target;
    if (input.id === 'opacity-slider') {
      const node = this.selected[0];
      if (!node) return;
      node.opacity = Math.max(0.05, Math.min(1, Number(input.value) / 100));
      this.viewer.updateNodeMaterial(node);
      this.commit('Прозрачность');
      this.markSaved();
      this.scheduleAutosave();
      return;
    }
    if (input.matches('[data-detachable-lid]')) {
      this.setDetachableLid(this.selected[0], input.checked);
      return;
    }
    if (input.id === 'rotation-angle') {
      const angle = Number(input.value);
      if (Number.isFinite(angle) && angle !== 0) {
        this.rotationAngle = Math.abs(angle);
        this.rotateSelection(angle);
      }
      return;
    }
    if (input.id === 'rotation-axis') {
      this.rotationAxis = Number(input.value);
      return;
    }
    if (input.id === 'chamfer-width') {
      const value = Number(input.value);
      const widths = this.faceSelections.map((face) => Number(face.maxWidth) || 1);
      const max = Math.max(0.05, widths.length ? Math.min(...widths) : 1);
      this.chamferWidth = Math.max(0.01, Math.min(Number.isFinite(value) ? value : 1, max));
      this.renderFaceInspector();
      return;
    }
    if (input.id === 'chamfer-smooth') {
      this.chamferSmooth = Math.max(1, Math.min(12, Math.round(Number(input.value) || 1)));
      this.renderFaceInspector();
      return;
    }
    if (input.id === 'extrude-distance') {
      this.extrudeDistance = Math.max(0.05, Number(input.value) || 2);
      return;
    }
    if (input.matches('[data-transform]')) {
      this.applyTransformInput(input);
      return;
    }
    if (input.matches('[data-param]')) {
      this.applyParam(input, true);
      return;
    }
    if (input.matches('[data-mesh-size]')) {
      this.applyMeshSize(input);
      return;
    }
    if (input.id === 'obj-name') {
      const node = this.selected[0];
      if (!node) return;
      const value = input.value.trim();
      if (value && value !== node.name) {
        node.name = value;
        this.afterMutation({ geometry: false, label: 'Переименование' });
        this.renderTree();
        this.renderInspector();
      }
      return;
    }
    if (input.id === 'hole-toggle') {
      const node = this.selected[0];
      if (!node) return;
      node.isHole = input.checked;
      this.afterMutation({ geometry: true, label: 'Отверстие' });
      this.renderAll();
    }
  }

  onInspectorInput(event) {
    const input = event.target;
    if (input.id === 'opacity-slider') {
      const node = this.selected[0];
      if (!node) return;
      node.opacity = Math.max(0.05, Math.min(1, Number(input.value) / 100));
      const value = this.dom.inspector.querySelector('#opacity-value');
      if (value) value.textContent = `${Math.round(node.opacity * 100)}%`;
      this.viewer.updateNodeMaterial(node);
      return;
    }
    if (input.id === 'chamfer-smooth') {
      this.chamferSmooth = Math.max(1, Math.min(12, Math.round(Number(input.value) || 1)));
      const output = input.parentElement.querySelector('output');
      if (output) output.textContent = this.chamferSmooth;
      return;
    }
    if (input.matches('input[type="range"][data-param]')) {
      const output = input.parentElement.querySelector('output');
      if (output) output.textContent = input.value;
      clearTimeout(this._paramTimer);
      this._paramTimer = setTimeout(() => this.applyParam(input, false), 90);
      return;
    }
    if (input.matches('input[type="text"][data-param], textarea[data-param]')) {
      clearTimeout(this._textTimer);
      const value = input.value;
      this._textTimer = setTimeout(() => {
        if (input.isConnected) {
          this.applyParam(input, false, value);
        }
      }, 220);
    }
  }

  applyTransformInput(input) {
    const node = this.selected[0];
    if (!node) return;
    const kind = input.dataset.transform;
    const axis = Number(input.dataset.axis);
    let value = Number(input.value);
    if (!Number.isFinite(value)) return;
    if (kind === 'pos') node.pos[axis] = value;
    else if (kind === 'rot') node.rot[axis] = value;
    else if (kind === 'scale') node.scale[axis] = Math.sign(value || 1) * Math.max(0.005, Math.abs(value / 100));
    this.commit('Преобразование');
    this.refresh({ geometry: false, all: false });
    this.renderInspector();
    this.renderStatus();
    this.markSaved();
    this.scheduleAutosave();
  }

  rotateSelection(degrees) {
    if (!Number.isFinite(degrees) || degrees === 0 || !this.selected.length) return;
    this.rotationAngle = Math.abs(degrees);
    const axis = Math.max(0, Math.min(2, this.rotationAxis));
    for (const node of this.selected) node.rot[axis] = round(node.rot[axis] + degrees, 4);
    this.commit('Точное вращение');
    this.viewer.sync();
    this.viewer.updateSelectionVisuals();
    this.renderInspector();
    this.renderStatus();
    this.markSaved();
    this.scheduleAutosave();
  }

  applyParam(input, commitFlag, textValue = null) {
    const node = this.selected[0];
    if (!node || node.type !== 'shape') return;
    const key = input.dataset.param;
    let value;
    if (textValue !== null) value = textValue;
    else if (input.type === 'number' || input.type === 'range') value = Number(input.value);
    else value = input.value;
    if (typeof value === 'number' && !Number.isFinite(value)) return;
    if (typeof value === 'number') {
      const field = SHAPE_LIBRARY.find((item) => item.kind === node.kind)?.fields
        .find((item) => item.key === key);
      if (field) {
        if (field.min !== undefined) value = Math.max(field.min, value);
        if (field.max !== undefined) value = Math.min(field.max, value);
        input.value = String(value);
      }
    }
    node.params[key] = value;
    if (node.kind === 'bolt' && key === 'preset') {
      const diameter = Number(String(value).slice(1));
      if (Number.isFinite(diameter) && diameter > 0) node.params.diameter = diameter;
    }
    this.syncDetachableLid(node);
    bumpCsg();
    this.viewer.sync();
    if (commitFlag) {
      this.commit('Параметры фигуры');
      this.renderInspector();
      this.renderStatus();
      this.markSaved();
      this.scheduleAutosave();
    }
  }

  applyMeshSize(input) {
    const node = this.selected[0];
    if (!node || node.kind !== 'mesh') return;
    const asset = this.assets.get(node.assetId);
    if (!asset) return;
    const geometry = asset.geometry;
    if (!geometry.boundingBox) geometry.computeBoundingBox();
    const axis = Number(input.dataset.axis);
    const base = [
      geometry.boundingBox.max.x - geometry.boundingBox.min.x,
      geometry.boundingBox.max.y - geometry.boundingBox.min.y,
      geometry.boundingBox.max.z - geometry.boundingBox.min.z,
    ][axis];
    const value = Number(input.value);
    if (!Number.isFinite(value) || value <= 0 || base <= 0) return;
    node.scale[axis] = value / base;
    this.commit('Размер');
    this.viewer.sync();
    this.renderInspector();
    this.renderStatus();
    this.markSaved();
    this.scheduleAutosave();
  }

  /* ───────────────────────────── события дерева ───────────────────────────── */

  onTreeClick(event) {
    const eye = event.target.closest('[data-eye]');
    if (eye) {
      event.stopPropagation();
      const node = this.findNodeAnywhere(eye.dataset.eye);
      if (!node) return;
      node.visible = !node.visible;
      this.afterMutation({ geometry: true, label: 'Видимость' });
      this.renderAll();
      return;
    }
    const toggle = event.target.closest('[data-toggle]');
    if (toggle) {
      event.stopPropagation();
      const id = toggle.dataset.toggle;
      if (this.expanded.has(id)) this.expanded.delete(id);
      else this.expanded.add(id);
      this.renderTree();
      return;
    }
    const row = event.target.closest('[data-select]');
    if (row) this.select([row.dataset.select]);
  }

  findNodeAnywhere(id) {
    const { byId } = collectTree(this.project);
    return byId.get(id) || null;
  }

  setRightTab(tab) {
    this.dom.rightTabs.querySelectorAll('[data-tab]').forEach((button) => {
      button.classList.toggle('active', button.dataset.tab === tab);
    });
    this.dom.tabInspector.classList.toggle('hidden', tab !== 'inspector');
    this.dom.tabTree.classList.toggle('hidden', tab !== 'tree');
  }

  /* ───────────────────────────── проект ───────────────────────────── */

  newProject(skipConfirm = false) {
    const doReset = () => this.resetProject();
    if (skipConfirm || !this.project.nodes.length) {
      doReset();
      return;
    }
    confirmDialog(
      this,
      'Новый проект',
      'Текущая сцена будет очищена. Не забудьте сохранить проект, если он вам ещё нужен.',
      'Создать',
      true,
    ).then((ok) => {
      if (ok) doReset();
    });
  }

  resetProject() {
    this.setFaceMode(false);
    this.toggleMeasure(false);
    clearTimeout(this._designAutosaveTimer);
    this._designSavedHash = null;
    for (const asset of this.assets.values()) asset.geometry.dispose();
    this.assets.clear();
    clearCsgCache();
    const previousBed = this.project.bed;
    Object.assign(this.project, createProject('Без названия'));
    this.project.bed = previousBed;
    this.project.__assets = this.assets;
    this.project.selection = [];
    this.expanded.clear();
    this.clipboard = null;
    this.history.reset(snapshotProject(this.project));
    this.savedHash = contentHash(this.project);
    this.viewer.updateBed();
    this.viewer.updateWorkplane();
    this.viewer.sync();
    this.renderAll();
    this.markSaved(this.savedHash);
    clearAutosave();
    this.scheduleAutosave();
    this.toast('Новый проект создан', 'success');
  }

  async openProject(file) {
    try {
      const text = await file.text();
      const loaded = this.loadProjectText(text, null);
      if (loaded.missing.length) {
        this.toast(
          `В проекте не хватает геометрии для: ${loaded.missing.join(', ')}`,
          'error',
        );
      } else {
        this.toast('Проект открыт', 'success');
      }
    } catch (error) {
      console.error(error);
      this.toast(`Не удалось открыть проект: ${error.message}`, 'error');
    }
  }

  loadProjectText(text, designId = null) {
    const tempAssets = new Map();
    const loaded = projectFromFile(text, tempAssets);
    for (const asset of this.assets.values()) asset.geometry.dispose();
    this.assets.clear();
    for (const [id, asset] of tempAssets) this.assets.set(id, asset);
    this.project = loaded.project;
    this.project.designId = designId;
    this.project.__assets = this.assets;
    this.project.selection = [];
    this._designSavedHash = designId ? contentHash(this.project) : null;
    this.expanded.clear();
    this.clipboard = null;
    this.setFaceMode(false);
    this.toggleMeasure(false);
    clearCsgCache();
    this.history.reset(snapshotProject(this.project));
    this.viewer.updateBed();
    this.viewer.updateWorkplane();
    this.viewer.sync();
    this.viewer.setView('fit');
    this.renderAll();
    this.markSaved(contentHash(this.project));
    this.scheduleAutosave();
    return loaded;
  }

  async openDesignLibrary() {
    if (this.project.designId && !this._savingDesign) {
      await this.autosaveLinkedDesign();
    }
    await this.autoSyncGoogle();
    let data = null;
    try {
      data = await this.busy('Читаю Мои проекты…', () => listDesigns());
    } catch (error) {
      console.error(error);
      this.toast(`Не удалось открыть Мои проекты: ${error.message}`, 'error');
      return;
    }
    this.openModal({
      title: 'Мои проекты',
      width: 'min(1120px, calc(100vw - 28px))',
      content: this.designLibraryHTML(data),
      actions: [{ label: 'Закрыть', kind: 'primary' }],
    });
    this.bindDesignLibrary(data);
  }

  designLibraryHTML(data) {
    const desktop = designsBackend() === 'desktop';
    const designs = data?.designs || [];
    const location = data?.dir || (desktop ? 'Kubik3D-designs' : 'Браузерное хранилище');
    const dateLabel = (value) => {
      const date = new Date(value);
      if (Number.isNaN(date.getTime())) return '';
      return date.toLocaleString('ru-RU', {
        day: '2-digit',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
      });
    };
    const sizeLabel = (bytes) => {
      if (!bytes) return '—';
      return bytes >= 1024 * 1024
        ? `${fmt(bytes / (1024 * 1024), 1)} МБ`
        : `${fmt(bytes / 1024, 1)} КБ`;
    };
    const cards = designs
      .map((design) => {
        const name = escapeHtml(design.name || 'Без названия');
        const search = escapeHtml(`${design.name || ''} ${design.id || ''}`.toLowerCase());
        return `
          <article class="design-card" data-design-card data-design-id="${escapeHtml(design.id)}" data-design-search="${search}">
            <div class="design-thumb">
              ${
                design.thumbnail
                  ? `<img src="${escapeHtml(design.thumbnail)}" alt="" loading="lazy" />`
                  : `<span class="design-thumb-empty">${icon('cube', 34)}</span>`
              }
            </div>
            <div class="design-card-body">
              <strong title="${name}">${name}</strong>
              <span>${dateLabel(design.updatedAt)}</span>
              <small>${numberFormat(design.triangles || 0)} треуг. · ${sizeLabel(design.bytes)}</small>
            </div>
            <div class="design-card-actions">
              <button class="btn tiny" data-design-open="${escapeHtml(design.id)}">Открыть</button>
              <button class="icon-btn design-delete" data-design-delete="${escapeHtml(design.id)}" title="Удалить проект">${icon('trash', 14)}</button>
            </div>
          </article>`;
      })
      .join('');
    return `
      <div class="designs-dialog">
        ${this.googleBarHTML()}
        <div class="designs-head">
          <div class="designs-location">
            <strong>Локальная библиотека</strong>
            <span title="${escapeHtml(location)}">${escapeHtml(location)}</span>
            <small>${designs.length} ${designs.length === 1 ? 'проект' : 'проектов'}</small>
          </div>
          <div class="designs-actions">
            <button class="btn tiny" data-designs-save>Сохранить текущий</button>
            <button class="btn tiny" data-designs-file>Открыть файл…</button>
            <button class="btn tiny" data-designs-download>Скачать .kubik3d</button>
            ${desktop ? '<button class="btn tiny" data-designs-folder>Открыть папку</button>' : ''}
          </div>
        </div>
        <div class="designs-search">
          <input id="design-search" type="search" placeholder="Поиск по названию…" autocomplete="off" />
        </div>
        <div class="designs-grid" id="designs-grid">${cards}</div>
        <div class="designs-empty" ${designs.length ? 'hidden' : ''}>
          ${icon('cube', 38)}
          <strong>Пока нет сохранённых проектов</strong>
          <p>Нажмите «Сохранить» в шапке — проект и его превью появятся в папке <code>Kubik3D-designs</code> рядом с программой.</p>
          <button class="btn primary" data-designs-save>Сохранить текущий проект</button>
        </div>
        <div class="designs-no-results" hidden>Ничего не найдено.</div>
      </div>`;
  }

  googleBarHTML() {
    const state = getGoogleState();
    const lastSync = state.lastSync
      ? new Date(state.lastSync).toLocaleString('ru-RU', {
        day: '2-digit',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
      })
      : 'ещё не синхронизировалось';
    if (!state.supported) {
      return `
        <div class="google-bar google-unsupported">
          <div class="google-identity">
            <span class="google-mark">G</span>
            <div><strong>Google Диск</strong><small>Синхронизация доступна в веб-версии на https. В EXE-версии проекты хранятся локально.</small></div>
          </div>
          <a class="btn tiny" href="https://fobosa11.github.io/Kubik3D/" target="_blank" rel="noopener">Открыть веб-версию</a>
        </div>`;
    }
    if (!state.clientId) {
      return `
        <div class="google-bar">
          <div class="google-identity">
            <span class="google-mark">G</span>
            <div><strong>Google Диск не подключён</strong><small>Один раз создайте OAuth Client ID — после этого вход в свой аккаунт будет доступен с любого устройства.</small></div>
          </div>
          <button class="btn tiny primary" data-google-action="setup">Настроить Google</button>
        </div>`;
    }
    if (!state.signedIn) {
      return `
        <div class="google-bar">
          <div class="google-identity">
            <span class="google-mark">G</span>
            <div><strong>Вход в Google</strong><small>Проекты будут синхронизироваться с вашим Google Диском. Другие пользователи не получат к ним доступ.</small></div>
          </div>
          <div class="google-bar-actions">
            <button class="btn tiny" data-google-action="setup">Настроить</button>
            <button class="btn tiny primary" data-google-action="signin">Войти через Google</button>
          </div>
        </div>`;
    }
    const person = state.profile || {};
    const label = person.name || person.email || 'Google-аккаунт';
    return `
      <div class="google-bar google-signed-in">
        <div class="google-identity">
          ${
            person.picture
              ? `<img class="google-avatar" src="${escapeHtml(person.picture)}" alt="" />`
              : '<span class="google-mark">G</span>'
          }
          <div>
            <strong>${escapeHtml(label)}</strong>
            <small>${person.email ? `${escapeHtml(person.email)} · ` : ''}Google Диск · ${escapeHtml(lastSync)}</small>
          </div>
        </div>
        <div class="google-bar-actions">
          <button class="btn tiny" data-google-action="sync">Синхронизировать</button>
          <button class="btn tiny" data-google-action="setup">Настроить</button>
          <button class="btn tiny" data-google-action="signout">Выйти</button>
        </div>
      </div>`;
  }

  async signInToGoogle() {
    try {
      // Вызываем вход напрямую из клика, чтобы браузер не заблокировал
      // всплывающее окно Google.
      await signInGoogle();
      const stats = await this.busy('Синхронизирую проекты…', () => syncGoogleDesigns());
      this._lastGoogleAutoSync = Date.now();
      this.toast(
        `Google подключён. Загружено: ${stats.uploaded}, скачано: ${stats.downloaded}`,
        'success',
      );
      await this.openDesignLibrary();
    } catch (error) {
      console.error(error);
      this.toast(`Google: ${error.message}`, 'error');
    }
  }

  async autoSyncGoogle() {
    if (!getGoogleState().signedIn || this._googleAutoSyncRunning) return false;
    if (Date.now() - this._lastGoogleAutoSync < 30000) return false;
    this._googleAutoSyncRunning = true;
    try {
      await syncGoogleDesigns();
      this._lastGoogleAutoSync = Date.now();
      if (
        this.dom.modalTitle.textContent === 'Мои проекты'
        && !this.dom.modalRoot.classList.contains('hidden')
      ) {
        await this.refreshDesignLibrary();
      }
      return true;
    } catch (error) {
      console.warn('Автосинхронизация Google не удалась', error);
      return false;
    } finally {
      this._googleAutoSyncRunning = false;
    }
  }

  async syncToGoogle() {
    try {
      const stats = await this.busy('Синхронизирую проекты…', () => syncGoogleDesigns());
      this._lastGoogleAutoSync = Date.now();
      const suffix = stats.errors.length ? ` · ошибок: ${stats.errors.length}` : '';
      this.toast(
        `Синхронизация: загружено ${stats.uploaded}, скачано ${stats.downloaded}${suffix}`,
        stats.errors.length ? 'error' : 'success',
      );
      await this.openDesignLibrary();
    } catch (error) {
      console.error(error);
      this.toast(`Синхронизация не выполнена: ${error.message}`, 'error');
    }
  }

  async signOutFromGoogle() {
    await signOutGoogle();
    this.toast('Google отключён. Локальные проекты остались на месте.', 'info');
    await this.openDesignLibrary();
  }

  async pushDesignToGoogle(id) {
    if (!id || this._googleUploadRunning || !getGoogleState().signedIn) return;
    this._googleUploadRunning = true;
    try {
      await uploadDesignById(id);
    } catch (error) {
      console.warn('Не удалось загрузить дизайн в Google Диск', error);
    } finally {
      this._googleUploadRunning = false;
    }
  }

  openGoogleSetupDialog() {
    const origin = window.location.origin;
    const current = getGoogleClientId();
    this.openModal({
      title: 'Подключение Google Диска',
      width: '680px',
      content: `
        <div class="google-setup">
          <p>Google требует <b>OAuth Client ID</b>, созданный в вашем аккаунте Google Cloud. Это публичный идентификатор приложения, не пароль; он хранится только в этом браузере.</p>
          <ol class="google-steps">
            <li>Откройте <a href="https://console.cloud.google.com/apis/credentials" target="_blank" rel="noopener">Google Cloud Console → Credentials</a> и создайте проект.</li>
            <li>В <b>APIs &amp; Services → Library</b> включите <b>Google Drive API</b>.</li>
            <li>В <b>OAuth consent screen</b> выберите External, добавьте scope <code>https://www.googleapis.com/auth/drive.file</code> и свой email в Test users (пока приложение в Testing).</li>
            <li><b>Create credentials → OAuth client ID → Web application</b>.</li>
            <li>В <b>Authorized JavaScript origins</b> добавьте <code>${escapeHtml(origin)}</code>${origin !== 'https://fobosa11.github.io' ? ' и <code>https://fobosa11.github.io</code>' : ''}.</li>
            <li>Скопируйте <b>Client ID</b> вида <code>1234567890-xxxx.apps.googleusercontent.com</code> в поле ниже.</li>
          </ol>
          <div class="field-row">
            <label for="google-client-id">OAuth Client ID</label>
            <input id="google-client-id" class="form-input" value="${escapeHtml(current)}" placeholder="....apps.googleusercontent.com" spellcheck="false" />
          </div>
          <p class="form-hint">Доступ к файлам: только <code>drive.file</code> — приложение видит лишь созданные им файлы в вашем Google Диске. Токен хранится в sessionStorage и не отправляется на сторонние серверы.</p>
        </div>`,
      actions: [
        { label: 'Отмена', kind: 'ghost' },
        {
          label: 'Сохранить',
          kind: 'primary',
          onClick: async () => {
            const input = this.dom.modalBody.querySelector('#google-client-id');
            const value = String(input?.value || '').trim();
            if (!value) {
              this.toast('Вставьте OAuth Client ID', 'error');
              return false;
            }
            if (!/\.apps\.googleusercontent\.com$/i.test(value)) {
              this.toast('Client ID должен заканчиваться на .apps.googleusercontent.com', 'error');
              return false;
            }
            setGoogleClientId(value);
            preloadGoogleIdentity();
            this.toast('Google Client ID сохранён', 'success');
            setTimeout(() => this.openDesignLibrary(), 80);
            return true;
          },
        },
      ],
    });
  }

  bindDesignLibrary(data) {
    const body = this.dom.modalBody;
    if (!body) return;
    const search = body.querySelector('#design-search');
    const cards = [...body.querySelectorAll('[data-design-card]')];
    const empty = body.querySelector('.designs-empty');
    const noResults = body.querySelector('.designs-no-results');
    const filter = () => {
      const query = String(search?.value || '').trim().toLowerCase();
      let visible = 0;
      for (const card of cards) {
        const show = !query || String(card.dataset.designSearch || '').includes(query);
        card.hidden = !show;
        if (show) visible += 1;
      }
      if (noResults) noResults.hidden = visible > 0 || !query;
      if (empty && !data?.designs?.length) empty.hidden = false;
    };
    search?.addEventListener('input', filter);
    filter();

    const saveButton = () => {
      this.closeModal();
      this.saveCurrentDesign();
    };
    body.querySelectorAll('[data-designs-save]').forEach((button) =>
      button.addEventListener('click', saveButton));
    body.querySelector('[data-designs-file]')?.addEventListener('click', () => {
      this.closeModal();
      this.dom.fileProject.click();
    });
    body.querySelector('[data-designs-download]')?.addEventListener('click', () => {
      this.saveProject();
    });
    body.querySelector('[data-designs-folder]')?.addEventListener('click', async () => {
      try {
        await openDesignsFolder();
      } catch (error) {
        this.toast(`Не удалось открыть папку: ${error.message}`, 'error');
      }
    });

    body.querySelectorAll('[data-google-action]').forEach((button) => {
      button.addEventListener('click', () => {
        const action = button.dataset.googleAction;
        if (action === 'setup') this.openGoogleSetupDialog();
        else if (action === 'signin') this.signInToGoogle();
        else if (action === 'sync') this.syncToGoogle();
        else if (action === 'signout') this.signOutFromGoogle();
      });
    });

    for (const card of cards) {
      card.addEventListener('click', (event) => {
        if (event.target.closest('button')) return;
        this.loadDesign(card.dataset.designId);
      });
      card.querySelector('[data-design-open]')?.addEventListener('click', () =>
        this.loadDesign(card.dataset.designId));
      card.querySelector('[data-design-delete]')?.addEventListener('click', () =>
        this.deleteDesignEntry(card.dataset.designId));
    }
  }

  async refreshDesignLibrary() {
    try {
      const data = await listDesigns();
      this.dom.modalBody.innerHTML = this.designLibraryHTML(data);
      this.bindDesignLibrary(data);
    } catch (error) {
      console.error(error);
      this.toast(`Не удалось обновить Мои проекты: ${error.message}`, 'error');
    }
  }

  async loadDesign(id) {
    if (!id) return;
    try {
      const data = await this.busy('Открываю проект…', () => readDesign(id));
      const loaded = this.loadProjectText(data.projectText, id);
      this.closeModal();
      if (loaded.missing.length) {
        this.toast(
          `Проект открыт, но не хватает геометрии: ${loaded.missing.join(', ')}`,
          'error',
        );
      } else {
        this.toast(`Открыт проект «${this.project.name}»`, 'success');
      }
    } catch (error) {
      console.error(error);
      this.toast(`Не удалось открыть проект: ${error.message}`, 'error');
    }
  }

  async deleteDesignEntry(id, name = '') {
    if (!id) return;
    const confirmed = await confirmDialog(
      this,
      'Удалить проект',
      `Удалить «${name || 'этот проект'}» из папки Kubik3D-designs? Файл и превью будут удалены.`,
      'Удалить',
      true,
    );
    if (!confirmed) {
      await this.openDesignLibrary();
      return;
    }
    try {
      if (getGoogleState().signedIn) {
        await this.busy('Удаляю проект из Google Диска…', () => deleteCloudDesign(id));
      }
      await deleteDesignRecord(id);
      if (this.project.designId === id) this.project.designId = null;
      this.toast('Проект удалён', 'success');
      this.closeModal();
      await this.openDesignLibrary();
    } catch (error) {
      console.error(error);
      this.toast(`Не удалось удалить проект: ${error.message}`, 'error');
      await this.openDesignLibrary();
    }
  }

  openSaveDesignDialog() {
    const suggested = this.project.name && this.project.name !== 'Без названия'
      ? this.project.name
      : 'Новый дизайн';
    const desktop = designsBackend() === 'desktop';
    this.openModal({
      title: 'Сохранить проект',
      width: '440px',
      content: `
        <p>Проект сохранится в локальную библиотеку${desktop ? ' в папке <code>Kubik3D-designs</code> рядом с программой' : ' браузера'}, а превью появится в «Моих проектах».</p>
        <div class="field-row">
          <label for="design-name">Название</label>
          <input id="design-name" class="form-input" maxlength="80" value="${escapeHtml(suggested)}" />
        </div>
        <p class="form-hint">Ctrl+S — сохранить; Ctrl+Shift+S — скачать файл .kubik3d.</p>`,
      actions: [
        { label: 'Отмена', kind: 'ghost' },
        {
          label: 'Сохранить',
          kind: 'primary',
          onClick: async () => {
            const input = this.dom.modalBody.querySelector('#design-name');
            const name = String(input?.value || '').trim();
            if (!name) {
              this.toast('Введите название проекта', 'error');
              return false;
            }
            const entry = await this.performSaveDesign(name, this.project.designId);
            return Boolean(entry);
          },
        },
      ],
    });
  }

  async saveCurrentDesign() {
    if (this._savingDesign) return;
    if (!this.project.designId) {
      this.openSaveDesignDialog();
      return;
    }
    await this.performSaveDesign(this.project.name, this.project.designId);
  }

  async performSaveDesign(name, designId = null) {
    if (this._savingDesign) return null;
    this._savingDesign = true;
    try {
      const cleanName = String(name || '').trim().slice(0, 80);
      if (!cleanName) throw new Error('Пустое название проекта');
      let projectText = '';
      let thumbnail = null;
      let triangles = 0;
      await this.busy('Сохраняю проект…', async () => {
        projectText = projectToFile(this.project, this.assets);
        triangles = this.sceneTriangles();
        thumbnail = await this.captureDesignThumbnail();
      });
      const result = await saveDesignRecord({
        id: designId,
        name: cleanName,
        projectText,
        thumbnail,
        triangles,
        bytes: projectText.length,
      });
      const entry = result?.entry;
      if (!entry?.id) throw new Error('Хранилище не вернуло идентификатор проекта');
      this.project.designId = entry.id;
      this.project.name = cleanName;
      this.dom.projectName.value = cleanName;
      this._designSavedHash = contentHash(this.project);
      this.markSaved();
      this.scheduleAutosave();
      if (designsBackend() === 'desktop') {
        this.toast(
          `Сохранено: ${cleanName}`,
          'success',
          'Открыть папку',
          () => openDesignsFolder().catch((error) => this.toast(error.message, 'error')),
        );
      } else {
        this.toast(`Сохранено: ${cleanName}`, 'success');
      }
      this.pushDesignToGoogle(entry.id);
      return entry;
    } catch (error) {
      console.error(error);
      this.toast(`Не удалось сохранить проект: ${error.message}`, 'error');
      return null;
    } finally {
      this._savingDesign = false;
    }
  }

  async captureDesignThumbnail() {
    try {
      const overlays = [
        this.viewer.selectionBox,
        ...this.viewer.selectionEdges,
        this.viewer.faceOverlay,
        this.viewer.measureGroup,
        this.viewer.gizmo?.getHelper?.(),
      ].filter(Boolean);
      const visibility = overlays.map((overlay) => overlay.visible);
      overlays.forEach((overlay) => {
        overlay.visible = false;
      });
      const source = this.viewer.screenshotDataURL();
      overlays.forEach((overlay, index) => {
        overlay.visible = visibility[index];
      });
      this.viewer.requestRender?.();
      if (!source) return null;
      const image = await new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = () => reject(new Error('Не удалось прочитать превью'));
        img.src = source;
      });
      const width = 480;
      const height = 300;
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const context = canvas.getContext('2d');
      context.fillStyle = '#0b0f16';
      context.fillRect(0, 0, width, height);
      const scale = Math.max(width / image.width, height / image.height);
      const drawWidth = image.width * scale;
      const drawHeight = image.height * scale;
      context.drawImage(
        image,
        (width - drawWidth) / 2,
        (height - drawHeight) / 2,
        drawWidth,
        drawHeight,
      );
      return canvas.toDataURL('image/jpeg', 0.84);
    } catch (error) {
      console.warn('Превью проекта не создано', error);
      return null;
    }
  }

  sceneTriangles() {
    let total = 0;
    for (const mesh of this.viewer.objects?.values?.() || []) {
      const geometry = mesh.geometry;
      if (!geometry) continue;
      total += geometry.index
        ? geometry.index.count / 3
        : geometry.attributes.position.count / 3;
    }
    return Math.round(total);
  }

  saveProject() {
    try {
      const text = projectToFile(this.project, this.assets);
      downloadBlob(new Blob([text], { type: 'application/json' }), projectFileName(this.project));
      this.markSaved(contentHash(this.project));
      this.toast('Файл .kubik3d скачан', 'success');
    } catch (error) {
      console.error(error);
      this.toast(`Не удалось скачать проект: ${error.message}`, 'error');
    }
  }

  async importFiles(files) {
    const parsed = [];
    await this.busy('Читаю файлы…', async () => {
      for (const file of files) {
        try {
          const result = await parseModelFile(file);
          result.geometry.computeBoundingBox();
          const box = result.geometry.boundingBox;
          const size = box.getSize(new THREE.Vector3());
          parsed.push({
            ...result,
            size,
            triangles: triangleCount(result.geometry),
          });
        } catch (error) {
          console.error(error);
          this.toast(`${file.name}: ${error.message}`, 'error');
        }
      }
    });
    if (!parsed.length) return;
    showImportDialog(this, parsed);
  }

  async performImport(parsed, options) {
    const created = [];
    await this.busy('Импортирую модели…', async () => {
      await nextTick();
      for (const item of parsed) {
        try {
          const geometry = normalizeImportedGeometry(item.geometry, {
            scale: options.scale,
            yUp: options.yUp,
          });
          geometry.computeBoundingBox();
          const asset = createAsset(geometry, item.name);
          this.assets.set(asset.id, asset);
          const box = geometry.boundingBox;
          const size = box.getSize(new THREE.Vector3());
          created.push({ asset, box: box.clone(), size, name: item.name });
          if (item.geometry !== geometry) item.geometry.dispose();
        } catch (error) {
          console.error(error);
          this.toast(`${item.name}: ${error.message}`, 'error');
        }
      }
    });
    if (!created.length) return;

    const gap = 10;
    const totalWidth =
      created.reduce((sum, item) => sum + item.size.x, 0) + gap * (created.length - 1);
    let cursor = -totalWidth / 2;
    const nodes = [];
    for (const item of created) {
      const node = createMeshNode(item.asset.id, item.name.replace(/\.(stl|obj)$/i, ''));
      node.color = PALETTE[(this.project.nodes.length + nodes.length) % PALETTE.length];
      node.pos = [
        cursor + item.size.x / 2,
        0,
        this.project.workplane - item.box.min.z,
      ];
      cursor += item.size.x + gap;
      nodes.push(node);
    }
    this.project.nodes.push(...nodes);
    this.project.selection = nodes.map((node) => node.id);
    this.afterMutation({ geometry: true, label: 'Импорт моделей' });
    this.viewer.updateSelectionVisuals();
    this.renderAll();
    const { parent } = collectTree(this.project);
    const box = new THREE.Box3();
    for (const node of nodes) {
      const nodeBox = new THREE.Box3();
      nodeBBox(node, parent, this.assets, nodeBox);
      box.union(nodeBox);
    }
    if (!box.isEmpty()) this.viewer.frameBox(box);
    this.toast(
      `Импортировано: ${nodes.length} ${nodes.length === 1 ? 'модель' : 'модели'}`,
      'success',
    );
  }

  collectGeometries(selectedOnly = false) {
    const nodes = selectedOnly ? this.selected : this.project.nodes;
    const { parent } = collectTree(this.project);
    const result = [];
    for (const node of nodes) {
      if (node.visible === false) continue;
      if (node.isHole) continue;
      const world = worldMatrix(node, parent, new THREE.Matrix4());
      try {
        const geometry = evaluateWorld(node, this.assets, world);
        if (geometry) result.push({ geometry, node });
      } catch (error) {
        console.error(error);
        this.toast(`Не удалось вычислить «${node.name}»: ${error.message}`, 'error');
      }
    }
    return result;
  }

  async exportSTL({ scope, format, filename }) {
    filename = String(filename || 'model').replace(/\.stl$/i, '');
    const items = await this.busy('Готовлю STL…', async () => {
      await nextTick();
      return this.collectGeometries(scope === 'selection');
    });
    if (!items.length) {
      this.toast('Нечего экспортировать — нет видимых деталей', 'error');
      return;
    }
    const geometries = items.map((item) => item.geometry);
    try {
      const triangles = geometries.reduce((sum, geo) => sum + triangleCount(geo), 0);
      const volume = geometries.reduce((sum, geo) => sum + meshVolume(geo), 0);
      let blob;
      if (format === 'ascii') {
        blob = new Blob([geometriesToAsciiSTL(geometries, filename)], {
          type: 'model/stl',
        });
      } else {
        blob = new Blob([geometriesToBinarySTL(geometries, `Kubik3D | ${filename}`)], {
          type: 'model/stl',
        });
      }
      downloadBlob(blob, `${safeFilename(filename, 'model')}.stl`);
      this.toast(
        `STL готов: ${numberFormat(triangles)} треуг., ${fmt(volume / 1000, 1)} см³`,
        'success',
      );
    } catch (error) {
      console.error(error);
      this.toast(`Не удалось создать STL: ${error.message}`, 'error');
    } finally {
      for (const geometry of geometries) geometry.dispose();
    }
  }

  inspectScene(selectedOnly = false) {
    const items = this.collectGeometries(selectedOnly);
    if (!items.length) return null;
    const result = inspectModel(items.map((item) => item.geometry));
    const box = new THREE.Box3();
    for (const item of items) box.union(item.geometry.boundingBox);
    const size = box.getSize(new THREE.Vector3());
    for (const item of items) item.geometry.dispose();
    return { ...result, size, objects: items.length };
  }

  /* ───────────────────────────── интерфейс ───────────────────────────── */

  renderAll() {
    this.renderInspector();
    this.renderTree();
    this.renderStatus();
    this.renderHistory();
    this.renderControls();
    this.renderCombineButtons();
    this.updateEmptyState();
  }

  renderCombineButtons() {
    const selected = this.selected;
    const groups = selected.filter((node) => node.type === 'group');
    this.dom.btnGroup.disabled = selected.length < 2;
    this.dom.btnUngroup.disabled = groups.length === 0;
    if (selected.length < 2) {
      this.dom.btnGroup.title =
        selected.length === 1
          ? 'Объединить: выберите ещё один объект (Shift+клик)'
          : 'Объединить: сначала выберите два или более объекта';
    } else {
      this.dom.btnGroup.title = `Объединить ${selected.length} объекта (Ctrl+G)`;
    }
    this.dom.btnUngroup.title = groups.length
      ? 'Разъединить выбранную группу (Ctrl+Shift+G)'
      : 'Разъединить: выберите группу';
  }

  renderControls() {
    this.dom.projectName.value = this.project.name;
    this.dom.workplaneInput.value = this.project.workplane;
    this.dom.snapSelect.value = ['0', '0.1', '0.25', '0.5', '1', '2', '5', '10'].includes(String(this.project.snap))
      ? String(this.project.snap)
      : 'custom';
    this.dom.snapCustom.value = this.project.snap > 0 ? String(this.project.snap) : '1';
    this.dom.bedVolumeCheck.checked = Boolean(this.project.showBedVolume);
    this.dom.projectName.title = this.project.name;
    this.dom.btnWpTop.disabled = !this.selected.length;
    this.dom.btnFace?.classList.toggle('active', this.faceMode);
    this.dom.modeSwitch.querySelectorAll('[data-mode]').forEach((button) => {
      button.classList.toggle('active', button.dataset.mode === this.mode);
    });
  }

  renderHistory() {
    this.dom.btnUndo.disabled = !this.history.canUndo();
    this.dom.btnRedo.disabled = !this.history.canRedo();
  }

  renderStatus() {
    const selected = this.selected;
    if (this.faceMode) {
      if (this.faceSelections.length) {
        const node = this.project.nodes.find((item) => item.id === this.faceSelections[0].nodeId);
        const area = this.faceSelections.reduce((sum, face) => sum + face.area, 0);
        this.dom.statusSelection.textContent = `Граней: ${this.faceSelections.length} · ${fmt(area, 1)} мм² · ${node?.name || ''}`;
      } else {
        this.dom.statusSelection.textContent = 'Режим граней — выберите грань';
      }
    } else if (!selected.length) {
      this.dom.statusSelection.textContent = 'Ничего не выбрано';
    } else if (selected.length === 1) {
      const node = selected[0];
      this.dom.statusSelection.textContent = `${typeLabel(node)} · ${node.name}`;
    } else {
      this.dom.statusSelection.textContent = `Выбрано: ${selected.length}`;
    }

    const total = this.project.nodes.length;
    this.dom.statusScene.textContent = total
      ? `${total} ${total === 1 ? 'объект' : total < 5 ? 'объекта' : 'объектов'}`
      : 'Сцена пуста';

    this.dom.statusWorkplane.textContent = `Плоскость Z = ${fmt(this.project.workplane, 1)} мм`;
    this.dom.statusSnap.textContent = SNAP_LABEL(this.project.snap);
    const bed = this.project.bed;
    this.dom.statusBed.textContent = `Стол ${fmt(bed.x, 0)} × ${fmt(bed.y, 0)} × ${fmt(bed.z, 0)} мм`;
    this.dom.statusScene.title = `${this.assets.size} импортированных файлов`;
    this.dom.treeCount.textContent = countTreeNodes(this.project.nodes);
  }

  setSceneTriangles(value) {
    this.dom.statusTris.textContent = `${numberFormat(value)} треуг.`;
  }

  setFps(fps) {
    this.dom.statusFps.textContent = `${fps} fps`;
  }

  updateEmptyState() {
    this.dom.emptyState.classList.toggle('hidden', this.project.nodes.length > 0);
  }

  renderInspector() {
    if (this.faceMode) {
      this.renderFaceInspector();
      return;
    }
    const nodes = this.selected;
    if (!nodes.length) {
      this.dom.inspector.innerHTML = `
        <div class="inspector-empty">
          ${icon('cursor', 34)}
          <strong>Ничего не выбрано</strong>
          <p>Кликните по объекту во вьюпорте или в списке «Объекты». Shift — выбрать несколько.</p>
        </div>`;
      return;
    }
    if (nodes.length > 1) {
      this.dom.inspector.innerHTML = this.renderMultiInspector(nodes);
      return;
    }
    this.dom.inspector.innerHTML = this.renderSingleInspector(nodes[0]);
  }

  renderMultiInspector(nodes) {
    const axes = ['x', 'y', 'z'];
    return `
      <div class="multi-title">
        <div class="count-badge">${nodes.length}</div>
        <div>
          <strong>Выбрано объектов</strong>
          <small>Общие действия и выравнивание</small>
        </div>
      </div>
      ${this.renderRotationControls()}
      <section class="prop-section">
        <div class="prop-heading">
          <h3>Выравнивание</h3>
          <span class="prop-note">по габариту</span>
        </div>
        <div class="align-rows">
          ${axes
            .map(
              (axis) => `
            <div class="align-row ${axis}">
              <span>${axis.toUpperCase()}</span>
              ${['min', 'center', 'max']
                .map(
                  (mode) =>
                    `<button title="${mode}" data-align="${axis}:${mode}">${alignIcon(axis, mode)}</button>`,
                )
                .join('')}
            </div>`,
            )
            .join('')}
        </div>
      </section>
      <section class="prop-section">
        <div class="prop-heading"><h3>Действия</h3></div>
        <div class="action-list">
          <button class="action-row" data-action="group">${icon('group')}Объединить (сгруппировать)<span class="shortcut">Ctrl+G</span></button>
          <button class="action-row" data-action="duplicate">${icon('duplicate')}Дублировать<span class="shortcut">Ctrl+D</span></button>
          <button class="action-row" data-action="hole">${icon('hole')}Сделать отверстиями<span class="shortcut">H</span></button>
          <button class="action-row" data-action="drop">${icon('fit')}Опустить на плоскость<span class="shortcut">D</span></button>
          <button class="action-row" data-action="center">${icon('cursor')}Центрировать на столе</button>
          <button class="action-row danger" data-action="delete">${icon('trash')}Удалить<span class="shortcut">Del</span></button>
        </div>
      </section>`;
  }

  renderSingleInspector(node) {
    const { parent } = collectTree(this.project);
    const box = new THREE.Box3();
    nodeBBox(node, parent, this.assets, box);
    const size = box.isEmpty() ? new THREE.Vector3() : box.getSize(new THREE.Vector3());
    // У группы начало координат может быть в центре объединённых габаритов,
    // а после вычитания центр остаётся в другом месте. Показываем реальный
    // центр результата, а не pos группы.
    const center = box.isEmpty() ? node.pos : box.getCenter(new THREE.Vector3());

    let geometry = null;
    try {
      if (node.type === 'group') {
        const result = evaluateGroupResult(node, this.assets);
        geometry = result?.geometry || null;
      } else {
        geometry = getBaseGeometry(node, this.assets);
      }
    } catch (error) {
      console.warn(error);
    }
    const tris = geometry ? triangleCount(geometry) : 0;
    const volume = geometry && tris < 160000 ? meshVolume(geometry) : null;

    const iconName =
      node.type === 'group' ? 'layers' : node.kind === 'mesh' ? 'mesh' : `shape-${node.kind}`;
    const isGroup = node.type === 'group';

    return `
      <div class="obj-title">
        <div class="obj-icon">${icon(iconName, 18)}</div>
        <div class="meta">
          <input id="obj-name" class="obj-name" value="${escapeHtml(node.name)}" maxlength="80" spellcheck="false" />
          <span class="obj-type">${typeLabel(node)}${node.isHole ? ' · отверстие' : ''}</span>
        </div>
        <div class="obj-tools">
          <button data-action="duplicate" title="Дублировать (Ctrl+D)">${icon('duplicate')}</button>
          <button data-action="delete" title="Удалить (Del)">${icon('trash')}</button>
        </div>
      </div>

      <section class="prop-section">
        <div class="toggle-row">
          <div class="toggle-label">
            <strong>Отверстие</strong>
            <small>Вычитается из группы</small>
          </div>
          <label class="switch">
            <input type="checkbox" id="hole-toggle" ${node.isHole ? 'checked' : ''} />
            <span class="switch-track"></span>
          </label>
        </div>
        <div class="toggle-row" style="margin-top:4px">
          <div class="toggle-label"><strong>Цвет</strong></div>
          <div class="color-row">
            ${PALETTE.map(
              (color) =>
                `<button class="swatch ${node.color === color ? 'active' : ''}" data-color="${color}" style="background:${color}" title="${color}"></button>`,
            ).join('')}
          </div>
        </div>
        <div class="opacity-row">
          <div class="toggle-label">
            <strong>Прозрачность</strong>
            <small id="opacity-value">${Math.round((node.opacity ?? 1) * 100)}%</small>
          </div>
          <input id="opacity-slider" type="range" min="5" max="100" step="1" value="${Math.round((node.opacity ?? 1) * 100)}" />
        </div>
      </section>

      ${this.renderRotationControls()}
      ${!isGroup && node.kind !== 'mesh' ? this.renderParams(node) : ''}
      ${node.kind === 'mesh' ? this.renderMeshSize(node, size) : ''}

      <section class="prop-section">
        <div class="prop-heading"><h3>Положение</h3><span class="prop-note">мм</span></div>
        <div class="vec-grid">
          ${this.vecField('pos', 0, 'X', node.pos[0], 0.01)}
          ${this.vecField('pos', 1, 'Y', node.pos[1], 0.01)}
          ${this.vecField('pos', 2, 'Z', node.pos[2], 0.01)}
        </div>
      </section>

      <section class="prop-section">
        <div class="prop-heading"><h3>Поворот</h3><span class="prop-note">градусы</span></div>
        <div class="vec-grid">
          ${this.vecField('rot', 0, 'X', node.rot[0], 1)}
          ${this.vecField('rot', 1, 'Y', node.rot[1], 1)}
          ${this.vecField('rot', 2, 'Z', node.rot[2], 1)}
        </div>
      </section>

      <section class="prop-section">
        <div class="prop-heading"><h3>Масштаб</h3><span class="prop-note">%</span></div>
        <div class="vec-grid">
          ${this.vecField('scale', 0, 'X', node.scale[0] * 100, 1)}
          ${this.vecField('scale', 1, 'Y', node.scale[1] * 100, 1)}
          ${this.vecField('scale', 2, 'Z', node.scale[2] * 100, 1)}
        </div>
      </section>

      <section class="prop-section">
        <div class="prop-heading"><h3>Габариты и объём</h3></div>
        <div class="info-grid">
          <div class="info-cell"><span>Габариты</span><strong>${fmt(size.x, 1)} × ${fmt(size.y, 1)} × ${fmt(size.z, 1)} мм</strong></div>
          <div class="info-cell"><span>Объём</span><strong>${volume === null ? '—' : `${fmt(volume / 1000, 1)} см³`}</strong></div>
          <div class="info-cell"><span>Треугольники</span><strong>${numberFormat(tris)}</strong></div>
          <div class="info-cell"><span>Позиция центра</span><strong>${fmt(center.x, 1)}, ${fmt(center.y, 1)}, ${fmt(center.z, 1)}</strong></div>
        </div>
      </section>

      <section class="prop-section">
        <div class="prop-heading"><h3>Действия</h3></div>
        <div class="action-list">
          ${isGroup ? `<button class="action-row" data-action="ungroup">${icon('ungroup')}Разгруппировать<span class="shortcut">Ctrl+Shift+G</span></button>` : ''}
          <button class="action-row" data-action="drop">${icon('fit')}Опустить на плоскость<span class="shortcut">D</span></button>
          <button class="action-row" data-action="center">${icon('cursor')}Центрировать на столе</button>
          <button class="action-row" data-action="duplicate">${icon('duplicate')}Дублировать<span class="shortcut">Ctrl+D</span></button>
        </div>
      </section>`;
  }

  vecField(kind, axis, label, value, step) {
    return `
      <label class="vec-field ${label.toLowerCase()}">
        <span>${label}</span>
        <input type="number" step="${step}" value="${round(value, 2)}" data-transform="${kind}" data-axis="${axis}" />
      </label>`;
  }

  renderRotationControls() {
    if (this.mode !== 'rotate') return '';
    return `
      <section class="prop-section rotation-controls">
        <div class="prop-heading"><h3>Точное вращение</h3><span class="prop-note">градусы</span></div>
        <div class="field-row">
          <label for="rotation-axis">Ось</label>
          <select class="select" id="rotation-axis">
            ${['X', 'Y', 'Z'].map((axis, index) => `<option value="${index}" ${this.rotationAxis === index ? 'selected' : ''}>${axis}</option>`).join('')}
          </select>
        </div>
        <div class="field-row">
          <label for="rotation-angle">Угол</label>
          <div class="input-unit"><input id="rotation-angle" type="number" step="0.1" value="${this.rotationAngle}" /><span>°</span></div>
        </div>
        <div class="preset-chips rotation-presets">
          ${[45, 90, 120, 180].map((angle) => `
            <button class="chip" data-rotate-by="${angle}">+${angle}°</button>
            <button class="chip" data-rotate-by="${-angle}">−${angle}°</button>
          `).join('')}
        </div>
      </section>`;
  }

  renderParams(node) {
    const def = SHAPE_LIBRARY.find((item) => item.kind === node.kind);
    if (!def) return '';
    const rows = def.fields
      .map((field) => {
        const value = node.params[field.key] ?? def.defaults[field.key];
        if (field.kind === 'checkbox') {
          return `
            <label class="check-row param-check">
              <input type="checkbox" data-detachable-lid data-param="${field.key}" ${value ? 'checked' : ''} />
              <span>${field.label}</span>
            </label>`;
        }
        if (field.kind === 'range') {
          return `
            <div class="param-row range">
              <label>${field.label}</label>
              <input type="range" data-param="${field.key}" min="${field.min}" max="${field.max}" step="${field.step || 1}" value="${value}" />
              <output>${value}</output>
            </div>`;
        }
        if (field.kind === 'text') {
          return `
            <div class="param-row text">
              <label>${field.label}</label>
              <input class="text-input" type="text" data-param="${field.key}" value="${escapeHtml(value)}" maxlength="120" />
            </div>`;
        }
        if (field.kind === 'textarea') {
          return `
            <div class="param-row text">
              <label>${field.label}</label>
              <textarea class="text-input param-textarea" data-param="${field.key}" rows="4">${escapeHtml(value)}</textarea>
              <button class="btn tiny sketch-editor-open" type="button" data-open-sketch-editor>Открыть редактор точек</button>
            </div>`;
        }
        if (field.kind === 'select') {
          return `
            <div class="param-row">
              <label>${field.label}</label>
              <div class="param-control">
                <select class="select param-select" data-param="${field.key}">
                  ${(field.options || [])
                    .map(
                      (option) =>
                        `<option value="${escapeHtml(option.value)}" ${String(value) === String(option.value) ? 'selected' : ''}>${escapeHtml(option.label)}</option>`,
                    )
                    .join('')}
                </select>
              </div>
            </div>`;
        }
        return `
          <div class="param-row">
            <label>${field.label}</label>
            <div class="param-control">
              <input class="param-input" type="number" data-param="${field.key}" min="${field.min ?? ''}" max="${field.max ?? ''}" step="${field.step || 1}" value="${round(value, 2)}" />
              <span class="param-unit">${field.unit || ''}</span>
            </div>
          </div>`;
      })
      .join('');
    const threadFamily = node.params.family ?? def.defaults.family ?? 'metric';
    const presetGroups = [
      { key: 'metric', title: 'Метрическая 60°' },
      { key: 'pipe', title: 'Трубная BSPP 55°' },
    ];
    const presetBlock =
      def.presets === 'thread'
        ? `
        <div class="preset-block">
          ${presetGroups
            .map((group) => {
              const presets = THREAD_PRESETS.filter((preset) => preset.group === group.key);
              if (!presets.length) return '';
              return `
                <div class="preset-label">${group.title}</div>
                <div class="preset-chips">
                  ${presets
                    .map((preset) => {
                      const active =
                        threadFamily === group.key &&
                        Math.abs((node.params.diameter ?? def.defaults.diameter) - preset.diameter) < 0.01 &&
                        Math.abs((node.params.pitch ?? def.defaults.pitch) - preset.pitch) < 0.001;
                      return `<button class="chip ${active ? 'active' : ''}" data-thread-preset="${escapeHtml(preset.label)}">${preset.label}</button>`;
                    })
                    .join('')}
                </div>`;
            })
            .join('')}
          <p class="form-hint">Профиль метрической резьбы — 60°. Зазор для печати задаётся по диаметру в пределах 0,1–0,4 мм.</p>
          <p class="form-hint">Чтобы получить отверстие с резьбой, включите «Отверстие» и объедините с деталью.</p>
        </div>`
        : '';
    const sketchHint = node.kind === 'sketch'
      ? '<p class="form-hint">Редактор точек поддерживает сетку, фон, скругления Безье и несколько примитивов с булевыми операциями. Нажмите «Открыть редактор точек».</p>'
      : '';

    return `
      <section class="prop-section">
        <div class="prop-heading"><h3>Параметры</h3><span class="prop-note">${escapeHtml(def.name)}</span></div>
        <div class="param-rows">${rows}</div>
        ${presetBlock}
        ${sketchHint}
      </section>`;
  }

  renderMeshSize(node, worldSize) {
    const asset = this.assets.get(node.assetId);
    if (!asset) return '';
    const box = asset.geometry.boundingBox || (asset.geometry.computeBoundingBox(), asset.geometry.boundingBox);
    const size = box.getSize(new THREE.Vector3());
    return `
      <section class="prop-section">
        <div class="prop-heading"><h3>Размер модели</h3><span class="prop-note">мм</span></div>
        <div class="vec-grid">
          ${[0, 1, 2]
            .map(
              (axis) => `
            <label class="vec-field ${['x', 'y', 'z'][axis]}">
              <span>${['X', 'Y', 'Z'][axis]}</span>
              <input type="number" step="0.1" value="${round(size.getComponent(axis), 2)}" data-mesh-size data-axis="${axis}" />
            </label>`,
            )
            .join('')}
        </div>
        <div class="form-hint">Фактические габариты: ${fmt(worldSize.x, 1)} × ${fmt(worldSize.y, 1)} × ${fmt(worldSize.z, 1)} мм</div>
      </section>`;
  }

  renderTree() {
    const roots = this.project.nodes;
    if (!roots.length) {
      this.dom.tree.innerHTML = `<div class="tree-empty">В сцене пока нет объектов.<br>Добавьте фигуру из библиотеки.</div>`;
      return;
    }
    const rows = [];
    const walk = (nodes, depth, rootId) => {
      for (const node of nodes) {
        const currentRoot = depth === 0 ? node.id : rootId;
        const isGroup = node.type === 'group';
        const expanded = this.expanded.has(node.id);
        const selected = this.project.selection.includes(currentRoot);
        const iconName = isGroup ? 'layers' : node.kind === 'mesh' ? 'mesh' : `shape-${node.kind}`;
        rows.push(`
          <div class="tree-row ${selected ? 'selected' : ''} ${node.visible === false ? 'hidden-object' : ''}"
               data-select="${currentRoot}" style="padding-left:${6 + depth * 14}px">
            ${
              isGroup
                ? `<button class="twisty ${expanded ? 'open' : ''}" data-toggle="${node.id}" title="Развернуть">${icon('chevron', 11)}</button>`
                : '<span class="twisty"></span>'
            }
            <span class="tree-icon">${icon(iconName, 14)}</span>
            <span class="tree-name ${node.isHole ? 'hole' : ''}" title="${escapeHtml(node.name)}">${escapeHtml(node.name)}</span>
            <button class="tree-eye" data-eye="${node.id}" title="${node.visible === false ? 'Показать' : 'Скрыть'}">
              ${icon(node.visible === false ? 'eye-off' : 'eye', 13)}
            </button>
          </div>`);
        if (isGroup && expanded) walk(node.children || [], depth + 1, currentRoot);
      }
    };
    walk(roots, 0, null);
    this.dom.tree.innerHTML = rows.join('');
  }

  /* ───────────────────────────── модальные окна и тосты ───────────────────────────── */

  async busy(label, fn) {
    this.dom.busyLabel.textContent = label;
    this.dom.busy.classList.remove('hidden');
    await nextTick();
    try {
      return await fn();
    } finally {
      this.dom.busy.classList.add('hidden');
    }
  }

  toast(message, type = 'info', actionText = null, action = null) {
    const element = document.createElement('div');
    element.className = `toast ${type}`;
    element.innerHTML = `<div>${escapeHtml(message)}${
      actionText ? ` <button class="toast-action">${escapeHtml(actionText)}</button>` : ''
    }</div>`;
    if (actionText && action) {
      element.querySelector('.toast-action').addEventListener('click', () => {
        action();
        element.remove();
      });
    }
    this.dom.toastRoot.appendChild(element);
    while (this.dom.toastRoot.children.length > 3) {
      this.dom.toastRoot.firstElementChild.remove();
    }
    const timeout = actionText ? 7000 : 3400;
    setTimeout(() => element.remove(), timeout);
  }

  openModal({ title, content, actions = [], width = null, onClose = null }) {
    this.dom.modalTitle.textContent = title;
    this.dom.modalBody.innerHTML = '';
    if (typeof content === 'string') this.dom.modalBody.innerHTML = content;
    else if (content) this.dom.modalBody.appendChild(content);

    this.dom.modalFoot.innerHTML = '';
    for (const action of actions) {
      const button = document.createElement('button');
      button.className = `btn ${action.kind || ''}`.trim();
      button.textContent = action.label;
      button.addEventListener('click', async () => {
        if (action.onClick) {
          const result = await action.onClick();
          if (result === false) return;
        }
        this.closeModal();
      });
      this.dom.modalFoot.appendChild(button);
    }
    if (!actions.length) this.dom.modalFoot.innerHTML = '';

    if (width) this.dom.modalRoot.querySelector('.modal').style.width = width;
    else this.dom.modalRoot.querySelector('.modal').style.width = '';

    this.dom.modalRoot.classList.remove('hidden');
    this._modalOnClose = onClose;
    const firstInput = this.dom.modalBody.querySelector('input, select, textarea');
    if (firstInput) setTimeout(() => firstInput.focus(), 40);
  }

  closeModal() {
    if (this.dom.modalRoot.classList.contains('hidden')) return;
    this.dom.modalRoot.classList.add('hidden');
    this.dom.modalBody.innerHTML = '';
    this.dom.modalFoot.innerHTML = '';
    const onClose = this._modalOnClose;
    this._modalOnClose = null;
    if (onClose) onClose();
  }

  dismissHint() {
    this.dom.viewportHint.classList.add('faded');
  }

  requestRender() {
    /* цикл рендера идёт постоянно */
  }

  onFrame() {
    /* зарезервировано для будущих обновлений */
  }

  /* ───────────────────────────── клавиатура ───────────────────────────── */

  onKeyDown(event) {
    if (this.dom.modalRoot.classList.contains('hidden') === false) {
      if (event.key === 'Escape') {
        event.preventDefault();
        this.closeModal();
      }
      return;
    }
    const target = event.target;
    const typing =
      target &&
      (['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName) || target.isContentEditable);
    const ctrlEarly = event.ctrlKey || event.metaKey;
    if (ctrlEarly && event.code === 'KeyS') {
      event.preventDefault();
      if (event.shiftKey) this.saveProject();
      else this.saveCurrentDesign();
      return;
    }
    if (ctrlEarly && event.code === 'KeyO') {
      event.preventDefault();
      if (event.shiftKey) this.dom.fileProject.click();
      else this.openDesignLibrary();
      return;
    }
    if (typing) {
      if (event.key === 'Escape') target.blur();
      return;
    }

    const ctrl = event.ctrlKey || event.metaKey;
    if (ctrl) {
      switch (event.code) {
        case 'KeyZ':
          event.preventDefault();
          if (event.shiftKey) this.redo();
          else this.undo();
          return;
        case 'KeyY':
          event.preventDefault();
          this.redo();
          return;
        case 'KeyG':
          event.preventDefault();
          if (event.shiftKey) this.ungroupSelection();
          else this.groupSelection();
          return;
        case 'KeyD':
          event.preventDefault();
          this.duplicateSelection();
          return;
        case 'KeyC':
          this.copySelection();
          return;
        case 'KeyV':
          this.pasteClipboard();
          return;
        case 'KeyS':
          event.preventDefault();
          if (event.shiftKey) this.saveProject();
          else this.saveCurrentDesign();
          return;
        case 'KeyO':
          event.preventDefault();
          if (event.shiftKey) this.dom.fileProject.click();
          else this.openDesignLibrary();
          return;
        default:
          break;
      }
    }

    switch (event.code) {
      case 'KeyW':
        this.setMode('translate');
        break;
      case 'KeyE':
        this.setMode('rotate');
        break;
      case 'KeyR':
        this.setMode('scale');
        break;
      case 'KeyH':
        this.toggleHole();
        break;
      case 'KeyD':
        this.dropSelection();
        break;
      case 'KeyF':
        this.viewer.setView('fit');
        break;
      case 'F2':
        event.preventDefault();
        this.toggleFaceMode();
        break;
      case 'KeyM':
        event.preventDefault();
        this.toggleMeasure();
        break;
      case 'KeyC':
        if (this.faceMode && this.faceSelections.length) {
          event.preventDefault();
          this.chamferFace();
        }
        break;
      case 'Delete':
      case 'Backspace':
        if (this.selected.length) {
          event.preventDefault();
          this.deleteSelection();
        }
        break;
      case 'Escape':
        if (this.closeTabletPanels()) break;
        if (this.viewer.measureMode) this.toggleMeasure(false);
        else if (this.faceMode) this.setFaceMode(false);
        else if (this.selected.length) this.select([]);
        break;
      case 'Slash':
        if (event.shiftKey) showHelpDialog(this);
        break;
      case 'F1':
        event.preventDefault();
        showHelpDialog(this);
        break;
      default:
        break;
    }
  }
}

function countTreeNodes(nodes) {
  let count = 0;
  for (const node of nodes) {
    count += 1;
    if (node.children) count += countTreeNodes(node.children);
  }
  return count;
}
