import * as THREE from 'three';
import fs from 'node:fs';
import { initCsg, unionSolids } from './src/core/csg.js';
import { collectFace, buildFacePrism } from './src/core/faces.js';
import { inspectModel, triangleCount, meshVolume } from './src/core/analysis.js';
await initCsg(fs.readFileSync('node_modules/manifold-3d/manifold.wasm'));
const box=new THREE.BoxGeometry(20,20,20);
function findFace(g,axis,sign){const pos=g.attributes.position,idx=g.index;const n=idx?idx.count/3:pos.count/3;for(let t=0;t<n;t++){const a=new THREE.Vector3().fromBufferAttribute(pos,idx?idx.getX(t*3):t*3),b=new THREE.Vector3().fromBufferAttribute(pos,idx?idx.getX(t*3+1):t*3+1),c=new THREE.Vector3().fromBufferAttribute(pos,idx?idx.getX(t*3+2):t*3+2);const nn=new THREE.Vector3().subVectors(b,a).cross(new THREE.Vector3().subVectors(c,a)).normalize();if(nn.getComponent(axis)*sign>.99)return t;}return -1;}
const top=collectFace(box,new THREE.Matrix4(),findFace(box,2,1)); const side=collectFace(box,new THREE.Matrix4(),findFace(box,0,1));
const p1=buildFacePrism(top,5); const p2=buildFacePrism(side,5);
let e1=unionSolids(box,[p1]); let e2=unionSolids(e1,[p2]);
console.log('seq union',triangleCount(e2),meshVolume(e2).toFixed(1),'open',inspectModel([e2]).openEdges,'nm',inspectModel([e2]).nonManifoldEdges);
e2.computeBoundingBox(); console.log('bbox',e2.boundingBox.min.toArray().map(v=>v.toFixed(1)),e2.boundingBox.max.toArray().map(v=>v.toFixed(1)));
p1.dispose();p2.dispose();e1.dispose();e2.dispose();
