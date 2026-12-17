import * as THREE from 'three';
import {
  cloneNode,
  collectTree,
  composeMatrix,
  nodeMatrix,
  setNodeFromMatrix,
  uid,
  worldMatrix,
} from './util.js';
import { SHAPE_DEFS, disposeGeometry, getBaseGeometry } from './shapes.js';
import { bumpCsg, evaluateGroupResult } from './csg.js';

export function createProject(name = 'Без названия') {
  return {
    version: 1,
    name,
    designId: null,
    nodes: [],
    selection: [],
    workplane: 0,
    snap: 1,
    bed: { x: 220, y: 220, z: 250 },
    showBedVolume: false,
    createdAt: new Date().toISOString(),
  };
}

export function selectedNodes(project) {
  const { byId } = collectTree(project);
  return project.nodes.filter(
    (node) => project.selection.includes(node.id) && byId.has(node.id),
  );
}

/**
 * Габариты узла в мировых координатах. Для групп считается объединение
 * габаритов детей (без дорогой булевой операции) — этого достаточно для
 * выравнивания, привязки к столу и рамки выделения.
 */
export function nodeBBox(node, parentMap, assets, target = new THREE.Box3()) {
  target.makeEmpty();
  const ancestors = [];
  let parent = parentMap ? parentMap.get(node.id) : null;
  while (parent) {
    ancestors.unshift(parent);
    parent = parentMap.get(parent.id);
  }
  const parentMatrix = new THREE.Matrix4();
  for (const ancestor of ancestors) {
    parentMatrix.multiply(nodeMatrix(ancestor, new THREE.Matrix4()));
  }

  const matrix = new THREE.Matrix4();
  const childMatrix = new THREE.Matrix4();
  const walk = (item, matrixParent) => {
    matrix.copy(matrixParent).multiply(nodeMatrix(item, childMatrix));
    if (item.type === 'group') {
      // Для группы важны габариты РЕЗУЛЬТАТА булевых операций, а не сумма
      // габаритов детей: отверстие может выходить за пределы оставшейся
      // детали, и тогда центр/привязка считались по пустоте.
      try {
        const result = evaluateGroupResult(item, assets);
        if (result?.geometry) {
          if (!result.geometry.boundingBox) result.geometry.computeBoundingBox();
          if (result.geometry.boundingBox && !result.geometry.boundingBox.isEmpty()) {
            target.union(result.geometry.boundingBox.clone().applyMatrix4(matrix));
            return;
          }
        }
      } catch (error) {
        console.warn(`Не удалось получить габариты группы «${item.name}»`, error);
      }
      for (const child of item.children || []) walk(child, matrix);
      return;
    }
    const geometry = getBaseGeometry(item, assets);
    if (!geometry) return;
    if (!geometry.boundingBox) geometry.computeBoundingBox();
    target.union(geometry.boundingBox.clone().applyMatrix4(matrix));
  };

  walk(node, parentMatrix);
  return target;
}

export function selectionBBox(project, assets) {
  const { parent, byId } = collectTree(project);
  const box = new THREE.Box3();
  for (const node of project.nodes) {
    if (!project.selection.includes(node.id) || !byId.has(node.id)) continue;
    const nodeBox = new THREE.Box3();
    nodeBBox(node, parent, assets, nodeBox);
    box.union(nodeBox);
  }
  return box;
}

export function createGroupFromSelection(project) {
  const nodes = selectedNodes(project);
  if (nodes.length < 2) return null;
  const { parent } = collectTree(project);
  const box = new THREE.Box3();
  for (const node of nodes) {
    const nodeBox = new THREE.Box3();
    nodeBBox(node, parent, project.__assets || new Map(), nodeBox);
    box.union(nodeBox);
  }
  const center = box.isEmpty()
    ? new THREE.Vector3(...nodes[0].pos)
    : box.getCenter(new THREE.Vector3());

  const groupMatrix = composeMatrix(
    [center.x, center.y, center.z],
    [0, 0, 0],
    [1, 1, 1],
  );
  const inverse = groupMatrix.clone().invert();

  const group = {
    id: uid('g'),
    type: 'group',
    name: `Группа ${countGroups(project) + 1}`,
    children: nodes,
    pos: [center.x, center.y, center.z],
    rot: [0, 0, 0],
    scale: [1, 1, 1],
    color: (nodes.find((n) => !n.isHole) || nodes[0]).color,
    opacity: 1,
    isHole: nodes.every((n) => n.isHole),
    visible: true,
  };

  for (const node of nodes) {
    const world = worldMatrix(node, parent, new THREE.Matrix4());
    const local = inverse.clone().multiply(world);
    setNodeFromMatrix(node, local);
  }

  const insertIndex = Math.min(
    ...nodes.map((n) => project.nodes.indexOf(n)).filter((i) => i >= 0),
  );
  const selectedIds = new Set(nodes.map((n) => n.id));
  project.nodes = project.nodes.filter((n) => !selectedIds.has(n.id));
  project.nodes.splice(insertIndex, 0, group);
  project.selection = [group.id];

  // Начало координат группы ставим в центр РЕЗУЛЬТАТА булевых операций,
  // а не в центр суммы габаритов. Иначе вращение группы с вырезом идёт
  // вокруг пустоты, а «Позиция центра» показывает несуществующий центр.
  try {
    const result = evaluateGroupResult(group, project.__assets || new Map());
    if (result?.geometry) {
      if (!result.geometry.boundingBox) result.geometry.computeBoundingBox();
      const localCenter = result.geometry.boundingBox?.getCenter(new THREE.Vector3());
      if (localCenter && Number.isFinite(localCenter.x)) {
        const delta = localCenter.clone();
        if (delta.lengthSq() > 1e-10) {
          group.pos = [group.pos[0] + delta.x, group.pos[1] + delta.y, group.pos[2] + delta.z];
          for (const child of group.children || []) {
            child.pos = [
              child.pos[0] - delta.x,
              child.pos[1] - delta.y,
              child.pos[2] - delta.z,
            ];
          }
          bumpCsg();
        }
      }
    }
  } catch (error) {
    console.warn('Не удалось выставить центр группы по результату', error);
  }
  return group;
}

export function ungroupNode(project, group) {
  if (!group || group.type !== 'group') return [];
  const { parent } = collectTree(project);
  const parentNode = parent.get(group.id);
  if (parentNode) return [];
  const index = project.nodes.indexOf(group);
  if (index < 0) return [];
  const groupWorld = worldMatrix(group, parent, new THREE.Matrix4());
  const children = group.children || [];
  for (const child of children) {
    const local = nodeMatrix(child, new THREE.Matrix4());
    const world = groupWorld.clone().multiply(local);
    setNodeFromMatrix(child, world);
    child.visible = group.visible ? child.visible : false;
  }
  project.nodes.splice(index, 1, ...children);
  project.selection = children.map((c) => c.id);
  return children;
}

export function countGroups(project, nodeList = project.nodes) {
  let count = 0;
  for (const node of nodeList) {
    if (node.type === 'group') {
      count += 1 + countGroups(project, node.children || []);
    }
  }
  return count;
}

export function removeFromSelection(project, ids) {
  const set = new Set(ids);
  project.selection = project.selection.filter((id) => !set.has(id));
}

export function deleteNodes(project, ids) {
  const set = new Set(ids);
  const walk = (list) => {
    const kept = [];
    for (const node of list) {
      if (set.has(node.id)) {
        disposeNodeGeometry(node);
        continue;
      }
      if (node.children) node.children = walk(node.children);
      kept.push(node);
    }
    return kept;
  };
  project.nodes = walk(project.nodes);
  removeFromSelection(project, ids);
}

function disposeNodeGeometry(node) {
  if (node.type === 'group') {
    for (const child of node.children || []) disposeNodeGeometry(child);
    return;
  }
  disposeGeometry(node.id);
}

export function duplicateNodes(project, ids, offset = [8, 8, 0]) {
  const clones = [];
  for (const node of project.nodes) {
    if (!ids.includes(node.id)) continue;
    const clone = cloneNode(node);
    clone.pos = [
      clone.pos[0] + offset[0],
      clone.pos[1] + offset[1],
      clone.pos[2] + offset[2],
    ];
    clones.push(clone);
  }
  if (!clones.length) return [];
  project.nodes.push(...clones);
  project.selection = clones.map((c) => c.id);
  return clones;
}

export function insertNodes(project, nodes, offset = [8, 8, 0]) {
  const clones = nodes.map((node) => {
    const clone = cloneNode(node);
    clone.pos = [
      clone.pos[0] + offset[0],
      clone.pos[1] + offset[1],
      clone.pos[2] + offset[2],
    ];
    return clone;
  });
  project.nodes.push(...clones);
  project.selection = clones.map((c) => c.id);
  return clones;
}

export function alignSelection(project, axis, mode) {
  const assets = project.__assets || new Map();
  const { parent, byId } = collectTree(project);
  const nodes = project.nodes.filter(
    (n) => project.selection.includes(n.id) && byId.has(n.id),
  );
  if (nodes.length < 2) return false;
  const total = new THREE.Box3();
  const boxes = new Map();
  for (const node of nodes) {
    const box = new THREE.Box3();
    nodeBBox(node, parent, assets, box);
    if (box.isEmpty()) continue;
    boxes.set(node.id, box);
    total.union(box);
  }
  if (total.isEmpty()) return false;
  const axisIndex = { x: 0, y: 1, z: 2 }[axis];
  if (axisIndex === undefined) return false;
  const totalMin = [total.min.x, total.min.y, total.min.z][axisIndex];
  const totalMax = [total.max.x, total.max.y, total.max.z][axisIndex];
  for (const node of nodes) {
    const box = boxes.get(node.id);
    if (!box) continue;
    const nodeMin = [box.min.x, box.min.y, box.min.z][axisIndex];
    const nodeMax = [box.max.x, box.max.y, box.max.z][axisIndex];
    let delta = 0;
    if (mode === 'min') delta = totalMin - nodeMin;
    else if (mode === 'max') delta = totalMax - nodeMax;
    else delta = (totalMin + totalMax) / 2 - (nodeMin + nodeMax) / 2;
    node.pos[axisIndex] += delta;
  }
  return true;
}

export function dropToWorkplane(project, ids = project.selection) {
  const assets = project.__assets || new Map();
  const { parent, byId } = collectTree(project);
  let changed = false;
  for (const node of project.nodes) {
    if (!ids.includes(node.id) || !byId.has(node.id)) continue;
    const box = new THREE.Box3();
    nodeBBox(node, parent, assets, box);
    if (box.isEmpty()) continue;
    const delta = project.workplane - box.min.z;
    if (Math.abs(delta) > 1e-6) {
      node.pos[2] += delta;
      changed = true;
    }
  }
  return changed;
}

export function centerOnBed(project, ids = project.selection) {
  const assets = project.__assets || new Map();
  const { parent, byId } = collectTree(project);
  const box = new THREE.Box3();
  for (const node of project.nodes) {
    if (!ids.includes(node.id) || !byId.has(node.id)) continue;
    const nodeBox = new THREE.Box3();
    nodeBBox(node, parent, assets, nodeBox);
    box.union(nodeBox);
  }
  if (box.isEmpty()) return false;
  const center = box.getCenter(new THREE.Vector3());
  for (const node of project.nodes) {
    if (!ids.includes(node.id)) continue;
    node.pos[0] -= center.x;
    node.pos[1] -= center.y;
  }
  return true;
}

export function topOfSelection(project, ids = project.selection) {
  const assets = project.__assets || new Map();
  const { parent, byId } = collectTree(project);
  const box = new THREE.Box3();
  for (const node of project.nodes) {
    if (!ids.includes(node.id) || !byId.has(node.id)) continue;
    const nodeBox = new THREE.Box3();
    nodeBBox(node, parent, assets, nodeBox);
    box.union(nodeBox);
  }
  return box.isEmpty() ? null : box.max.z;
}

export function typeLabel(node) {
  if (!node) return '';
  if (node.type === 'group') return 'Группа';
  if (node.kind === 'mesh') return 'Импорт';
  return SHAPE_DEFS[node.kind]?.name || 'Фигура';
}

export function snapshotProject(project) {
  return JSON.stringify({
    name: project.name,
    nodes: project.nodes,
    selection: project.selection,
    workplane: project.workplane,
    snap: project.snap,
    bed: project.bed,
    showBedVolume: project.showBedVolume,
  });
}

export function restoreProject(project, snapshot) {
  const data = JSON.parse(snapshot);
  project.name = data.name ?? project.name;
  project.nodes = data.nodes || [];
  project.selection = data.selection || [];
  project.workplane = data.workplane ?? 0;
  project.snap = data.snap ?? 1;
  project.bed = data.bed || { x: 220, y: 220, z: 250 };
  project.showBedVolume = Boolean(data.showBedVolume);
  return project;
}

export function walkNodes(nodes, callback) {
  for (const node of nodes) {
    callback(node);
    if (node.children) walkNodes(node.children, callback);
  }
}

export function usedAssetIds(project) {
  const ids = new Set();
  walkNodes(project.nodes, (node) => {
    if (node.kind === 'mesh' && node.assetId) ids.add(node.assetId);
  });
  return ids;
}
