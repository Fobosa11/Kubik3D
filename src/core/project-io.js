import * as THREE from 'three';
import {
  base64FromBytes,
  bytesFromBase64,
  safeFilename,
} from './util.js';
import { createProject, usedAssetIds, walkNodes } from './project.js';

function serializeGeometry(geometry) {
  const position = geometry.attributes.position;
  if (!position) return null;
  let index = geometry.index;
  if (!index) {
    const indices = new Uint32Array(position.count);
    for (let i = 0; i < position.count; i += 1) indices[i] = i;
    index = new THREE.BufferAttribute(indices, 1);
  }
  const posBytes = new Uint8Array(
    position.array.buffer,
    position.array.byteOffset,
    position.array.byteLength,
  );
  const idxBytes = new Uint8Array(
    index.array.buffer,
    index.array.byteOffset,
    index.array.byteLength,
  );
  return {
    position: base64FromBytes(posBytes),
    index: base64FromBytes(idxBytes),
    vertices: position.count,
  };
}

function deserializeGeometry(data) {
  if (!data || !data.position) return null;
  const posBytes = bytesFromBase64(data.position);
  const idxBytes = bytesFromBase64(data.index || '');
  const positions = new Float32Array(
    posBytes.buffer,
    posBytes.byteOffset,
    posBytes.byteLength / 4,
  );
  const indices = new Uint32Array(
    idxBytes.buffer,
    idxBytes.byteOffset,
    idxBytes.byteLength / 4,
  );
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  if (indices.length) geometry.setIndex(new THREE.BufferAttribute(indices, 1));
  geometry.computeVertexNormals();
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return geometry;
}

export function projectToFile(project, assets) {
  const used = usedAssetIds(project);
  const assetsOut = {};
  for (const id of used) {
    const asset = assets.get(id);
    if (!asset) continue;
    if (!asset._serializedGeometry) {
      const serialized = serializeGeometry(asset.geometry);
      if (!serialized) continue;
      Object.defineProperty(asset, '_serializedGeometry', {
        value: serialized,
        enumerable: false,
        writable: true,
      });
    }
    assetsOut[id] = {
      name: asset.name || 'Импорт',
      ...asset._serializedGeometry,
    };
  }
  return JSON.stringify(
    {
      format: 'kubik3d',
      version: 1,
      savedAt: new Date().toISOString(),
      project: {
        name: project.name,
        designId: project.designId || null,
        nodes: project.nodes,
        selection: project.selection,
        workplane: project.workplane,
        snap: project.snap,
        bed: project.bed,
        showBedVolume: project.showBedVolume,
      },
      assets: assetsOut,
    },
    null,
    1,
  );
}

export function projectFromFile(text, assets) {
  const data = JSON.parse(text);
  if (!data || data.format !== 'kubik3d' || !data.project) {
    throw new Error('Это не файл проекта Кубик3D');
  }
  const project = createProject(data.project.name || 'Без названия');
  project.designId = typeof data.project.designId === 'string' ? data.project.designId : null;
  project.nodes = Array.isArray(data.project.nodes) ? data.project.nodes : [];
  project.selection = Array.isArray(data.project.selection)
    ? data.project.selection
    : [];
  project.workplane = Number(data.project.workplane) || 0;
  project.snap = Number(data.project.snap) || 1;
  project.bed = data.project.bed || { x: 220, y: 220, z: 250 };
  project.showBedVolume = Boolean(data.project.showBedVolume);
  project.createdAt = data.project.createdAt || new Date().toISOString();

  const imported = new Map();
  for (const [id, assetData] of Object.entries(data.assets || {})) {
    const geometry = deserializeGeometry(assetData);
    if (!geometry) continue;
    const triangles = Math.floor(
      (geometry.index ? geometry.index.count : geometry.attributes.position.count) / 3,
    );
    imported.set(id, {
      id,
      name: assetData.name || 'Импорт',
      geometry,
      triangles,
    });
  }
  for (const [id, asset] of imported) assets.set(id, asset);

  // Битые ссылки на ассеты заменяем пустыми фигурами, чтобы проект открывался.
  const missing = [];
  walkNodes(project.nodes, (node) => {
    if (node.kind === 'mesh' && (!node.assetId || !assets.has(node.assetId))) {
      missing.push(node.name);
    }
  });
  project.selection = project.selection.filter((id) =>
    project.nodes.some((node) => node.id === id),
  );
  return { project, missing };
}

export function autosaveProject(app) {
  const key = 'kubik3d.autosave.v1';
  try {
    const text = projectToFile(app.project, app.assets);
    localStorage.setItem(key, text);
    localStorage.setItem(
      `${key}.meta`,
      JSON.stringify({ savedAt: Date.now(), bytes: text.length }),
    );
    return true;
  } catch (error) {
    // Скорее всего, превышена квота localStorage (большие STL).
    try {
      const text = JSON.stringify({
        format: 'kubik3d',
        version: 1,
        project: {
          name: app.project.name,
          designId: app.project.designId || null,
          nodes: app.project.nodes,
          selection: app.project.selection,
          workplane: app.project.workplane,
          snap: app.project.snap,
          bed: app.project.bed,
          showBedVolume: app.project.showBedVolume,
        },
        assets: {},
        assetsOmitted: true,
      });
      localStorage.setItem(key, text);
      return true;
    } catch (inner) {
      console.warn('Автосохранение недоступно', inner);
      return false;
    }
  }
}

export function loadAutosave(assets) {
  const key = 'kubik3d.autosave.v1';
  const text = localStorage.getItem(key);
  if (!text) return null;
  try {
    const loaded = projectFromFile(text, assets);
    const meta = JSON.parse(localStorage.getItem(`${key}.meta`) || '{}');
    loaded.assetsOmitted = text.includes('"assetsOmitted":true');
    loaded.savedAt = meta.savedAt || null;
    return loaded;
  } catch (error) {
    console.warn('Не удалось восстановить автосохранение', error);
    return null;
  }
}

export function clearAutosave() {
  localStorage.removeItem('kubik3d.autosave.v1');
  localStorage.removeItem('kubik3d.autosave.v1.meta');
}

export function projectFileName(project) {
  return `${safeFilename(project.name, 'model')}.kubik3d`;
}

export { serializeGeometry, deserializeGeometry };
