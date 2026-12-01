import * as THREE from 'three';

export const DEG = Math.PI / 180;
export const RAD = 180 / Math.PI;

let seq = 0;
export function uid(prefix = 'n') {
  seq += 1;
  return `${prefix}${Date.now().toString(36)}${seq.toString(36)}`;
}

export function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

export function fmt(value, digits = 2) {
  if (!Number.isFinite(value)) return '—';
  const rounded = Number(value.toFixed(digits));
  return String(rounded).replace('.', ',');
}

export function fmtMm(value, digits = 1) {
  return `${fmt(value, digits)} мм`;
}

export function cm3(mm3) {
  return (mm3 / 1000).toFixed(1).replace('.', ',');
}

const _pos = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _scale = new THREE.Vector3();
const _euler = new THREE.Euler();
const _mat = new THREE.Matrix4();

export function composeMatrix(pos, rotDeg, scale, target = new THREE.Matrix4()) {
  _pos.set(pos[0], pos[1], pos[2]);
  _quat.setFromEuler(
    _euler.set(rotDeg[0] * DEG, rotDeg[1] * DEG, rotDeg[2] * DEG, 'XYZ'),
  );
  _scale.set(scale[0], scale[1], scale[2]);
  return target.compose(_pos, _quat, _scale);
}

export function nodeMatrix(node, target = new THREE.Matrix4()) {
  return composeMatrix(node.pos, node.rot, node.scale, target);
}

/** Записывает мировую матрицу в узел (позиция/поворот/масштаб). */
export function setNodeFromMatrix(node, matrix) {
  matrix.decompose(_pos, _quat, _scale);
  _euler.setFromQuaternion(_quat, 'XYZ');
  node.pos = [_pos.x, _pos.y, _pos.z];
  node.rot = [_euler.x * RAD, _euler.y * RAD, _euler.z * RAD];
  node.scale = [_scale.x, _scale.y, _scale.z];
}

export function collectTree(project) {
  const byId = new Map();
  const parent = new Map();
  const roots = project.nodes;
  const walk = (nodes, parentNode) => {
    for (const node of nodes) {
      byId.set(node.id, node);
      parent.set(node.id, parentNode);
      if (node.children) walk(node.children, node);
    }
  };
  walk(roots, null);
  return { byId, parent, roots };
}

export function findNode(project, id) {
  return collectTree(project).byId.get(id) || null;
}

export function worldMatrix(node, parentMap, target = new THREE.Matrix4()) {
  const chain = [];
  let current = node;
  while (current) {
    chain.push(current);
    current = parentMap.get(current.id) || null;
  }
  target.identity();
  for (let i = chain.length - 1; i >= 0; i -= 1) {
    target.multiply(nodeMatrix(chain[i], _mat));
  }
  return target;
}

export function cloneNode(node) {
  const copy = {
    ...node,
    id: uid('n'),
    pos: [...node.pos],
    rot: [...node.rot],
    scale: [...node.scale],
    params: node.params ? { ...node.params } : undefined,
  };
  if (node.children) copy.children = node.children.map(cloneNode);
  return copy;
}

export function deepEqual(a, b) {
  return JSON.stringify(a) === JSON.stringify(b);
}

export function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export function safeFilename(name, fallback = 'model') {
  const cleaned = String(name || '')
    .replace(/[\\/:*?"<>|]+/g, '_')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned || fallback;
}

export function base64FromBytes(bytes) {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode.apply(
      null,
      bytes.subarray(i, Math.min(i + chunk, bytes.length)),
    );
  }
  return btoa(binary);
}

export function bytesFromBase64(base64) {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

export function nextTick() {
  return new Promise((resolve) => setTimeout(resolve, 16));
}
