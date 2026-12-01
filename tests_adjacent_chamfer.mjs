import * as THREE from 'three';
import fs from 'node:fs';
import { initCsg, subtractSolids, unionSolids } from './src/core/csg.js';
import { collectFace, buildChamferCutters, buildFacePrism } from './src/core/faces.js';
import { inspectModel, triangleCount, meshVolume } from './src/core/analysis.js';
await initCsg(fs.readFileSync('node_modules/manifold-3d/manifold.wasm'));
const box=new THREE.BoxGeometry(20,20,20);
function findFace(g, axis, sign){const pos=g.attributes.position, idx=g.index;const n=idx?idx.count/3:pos.count/3;for(let t=0;t<n;t++){const a=new THREE.Vector3().fromBufferAttribute(pos,idx?idx.getX(t*3):t*3),b=new THREE.Vector3().fromBufferAttribute(pos,idx?idx.getX(t*3+1):t*3+1),c=new THREE.Vector3().fromBufferAttribute(pos,idx?idx.getX(t*3+2):t*3+2);const nn=new THREE.Vector3().subVectors(b,a).cross(new THREE.Vector3().subVectors(c,a)).normalize();if(nn.getComponent(axis)*sign>.99)return t;}return -1;}
let g=box;
let f=collectFace(g,new THREE.Matrix4(),findFace(g,2,1)); let b=buildChamferCutters(f,2,3); let r=subtractSolids(g,b.cutters); b.cutters.forEach(c=>c.dispose());
console.log('top chamfer',triangleCount(r),meshVolume(r).toFixed(1),JSON.stringify(inspectModel([r])));
f=collectFace(r,new THREE.Matrix4(),findFace(r,0,1)); console.log('side face',!!f,f&&f.boundary.length,f&&f.area.toFixed(1)); b=buildChamferCutters(f,2,3); const r2=subtractSolids(r,b.cutters); b.cutters.forEach(c=>c.dispose());
const info=inspectModel([r2]); console.log('adjacent chamfer',triangleCount(r2),meshVolume(r2).toFixed(1),'open',info.openEdges,'nm',info.nonManifoldEdges,'shells',info.shells);
r2.computeBoundingBox(); console.log('bbox',r2.boundingBox.min.toArray().map(v=>v.toFixed(2)),r2.boundingBox.max.toArray().map(v=>v.toFixed(2)));
