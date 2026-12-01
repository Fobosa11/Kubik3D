import * as THREE from 'three';
import { SHAPE_LIBRARY, createShapeNode, getBaseGeometry } from './src/core/shapes.js';
import { inspectModel, triangleCount, meshVolume } from './src/core/analysis.js';
for (const def of SHAPE_LIBRARY.filter(d=>['pyramid','hemisphere','capsule','prism','thread'].includes(d.kind))) {
  const node = createShapeNode(def.kind);
  const g = getBaseGeometry(node, new Map());
  const info = inspectModel([g]);
  g.computeBoundingBox();
  const size = g.boundingBox.getSize(new THREE.Vector3());
  console.log(def.kind.padEnd(10), 'tris', String(triangleCount(g)).padStart(6), 'vol', meshVolume(g).toFixed(1).padStart(9), 'open', info.openEdges, 'nm', info.nonManifoldEdges, 'bbox', size.toArray().map(v=>v.toFixed(1)).join('×'));
}
