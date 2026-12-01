import * as THREE from 'three';
import fs from 'node:fs';
import { initCsg, subtractSolids, unionSolids } from './src/core/csg.js';
import { collectFace, buildChamferCutters, buildFacePrism } from './src/core/faces.js';
import { inspectModel, triangleCount, meshVolume } from './src/core/analysis.js';
await initCsg(fs.readFileSync('node_modules/manifold-3d/manifold.wasm'));
const box=new THREE.BoxGeometry(20,20,20);
function findFace(g, axis, sign){const pos=g.attributes.position, idx=g.index;const n=idx?idx.count/3:pos.count/3;for(let t=0;t<n;t++){const a=new THREE.Vector3().fromBufferAttribute(pos,idx?idx.getX(t*3):t*3),b=new THREE.Vector3().fromBufferAttribute(pos,idx?idx.getX(t*3+1):t*3+1),c=new THREE.Vector3().fromBufferAttribute(pos,idx?idx.getX(t*3+2):t*3+2);const nn=new THREE.Vector3().subVectors(b,a).cross(new THREE.Vector3().subVectors(c,a)).normalize();if(nn.getComponent(axis)*sign>.99)return t;}return -1;}
const topFace=collectFace(box,new THREE.Matrix4(),findFace(box,2,1));
const sideFace=collectFace(box,new THREE.Matrix4(),findFace(box,0,1));
const topBuild=buildChamferCutters(topFace,2,3); const sideBuild=buildChamferCutters(sideFace,2,3);
let r=subtractSolids(box,topBuild.cutters); console.log('after top',inspectModel([r]).openEdges,inspectModel([r]).nonManifoldEdges,meshVolume(r).toFixed(1));
let r2=subtractSolids(r,sideBuild.cutters); console.log('simultaneous sequential',triangleCount(r2),meshVolume(r2).toFixed(1),'open',inspectModel([r2]).openEdges,'nm',inspectModel([r2]).nonManifoldEdges);
topBuild.cutters.forEach(c=>c.dispose()); sideBuild.cutters.forEach(c=>c.dispose()); r.dispose(); r2.dispose();
// Extrusions of adjacent faces from original
const topPrism=buildFacePrism(topFace,5); const sidePrism=buildFacePrism(sideFace,5);
let e=unionSolids(box,[topPrism,sidePrism]); console.log('double extrude',triangleCount(e),meshVolume(e).toFixed(1),'open',inspectModel([e]).openEdges,'nm',inspectModel([e]).nonManifoldEdges);
e.computeBoundingBox(); console.log('bbox',e.boundingBox.min.toArray().map(v=>v.toFixed(1)),e.boundingBox.max.toArray().map(v=>v.toFixed(1)));
topPrism.dispose(); sidePrism.dispose(); e.dispose();
// negative double extrusion
const topCut=buildFacePrism(topFace,-5); const sideCut=buildFacePrism(sideFace,-5);
let d=subtractSolids(box,[topCut]); let d2=subtractSolids(d,[sideCut]); console.log('double indent',triangleCount(d2),meshVolume(d2).toFixed(1),'open',inspectModel([d2]).openEdges,'nm',inspectModel([d2]).nonManifoldEdges);
topCut.dispose(); sideCut.dispose(); d.dispose(); d2.dispose();
