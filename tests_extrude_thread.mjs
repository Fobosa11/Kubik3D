import * as THREE from 'three';
import fs from 'node:fs';
import { initCsg, subtractSolids, unionSolids } from './src/core/csg.js';
import { collectFace, buildFacePrism, buildChamferCutters } from './src/core/faces.js';
import { inspectModel, triangleCount, meshVolume } from './src/core/analysis.js';
import { createShapeNode, getBaseGeometry } from './src/core/shapes.js';
await initCsg(fs.readFileSync('node_modules/manifold-3d/manifold.wasm'));
const geo = new THREE.BoxGeometry(20,20,20);
function findFace(geometry, axis, sign, triIndex=0){
  const pos=geometry.attributes.position, idx=geometry.index; const n=idx?idx.count/3:pos.count/3;
  for(let t=0;t<n;t++){const a=new THREE.Vector3().fromBufferAttribute(pos,idx?idx.getX(t*3):t*3),b=new THREE.Vector3().fromBufferAttribute(pos,idx?idx.getX(t*3+1):t*3+1),c=new THREE.Vector3().fromBufferAttribute(pos,idx?idx.getX(t*3+2):t*3+2);const nn=new THREE.Vector3().subVectors(b,a).cross(new THREE.Vector3().subVectors(c,a)).normalize(); if(nn.getComponent(axis)*sign>0.99 && nn.getComponent(axis)*sign>0.99){ if(triIndex--<=0) return t; }}
  return -1;
}
for (const depth of [5,-5]) {
  const idx=findFace(geo,2,1); const face=collectFace(geo,new THREE.Matrix4(),idx); const prism=buildFacePrism(face,depth);
  let res = depth>0 ? unionSolids(geo,[prism]) : subtractSolids(geo,[prism]);
  const info=inspectModel([res]); res.computeBoundingBox(); const size=res.boundingBox.getSize(new THREE.Vector3());
  console.log('extrude',depth,'tris',triangleCount(res),'vol',meshVolume(res).toFixed(1),'open',info.openEdges,'nm',info.nonManifoldEdges,'size',size.toArray().map(v=>v.toFixed(1)));
  res.dispose(); prism.dispose();
}
// rounded chamfer segments
for (const seg of [1,4,8]) {
  const face=collectFace(geo,new THREE.Matrix4(),findFace(geo,2,1)); face.maxWidth=6.4;
  const built=buildChamferCutters(face,2,seg); const res=subtractSolids(geo,built.cutters); const info=inspectModel([res]);
  console.log('chamfer seg',seg,'tris',triangleCount(res),'vol',meshVolume(res).toFixed(1),'open',info.openEdges,'nm',info.nonManifoldEdges);
  res.dispose(); built.cutters.forEach(c=>c.dispose());
}
// thread profiles
for (const [label,params] of [['metric',{}],['pipe G1/2',{family:'pipe',diameter:20.955,pitch:1.814,length:20}],['internal M8',{fit:'internal',allowance:0.35}]] ) {
  const node=createShapeNode('thread',{params:{...nodeDefaults(),...params}}); const g=getBaseGeometry(node,new Map()); const info=inspectModel([g]); g.computeBoundingBox(); const s=g.boundingBox.getSize(new THREE.Vector3());
  console.log(label,'tris',triangleCount(g),'vol',meshVolume(g).toFixed(1),'open',info.openEdges,'nm',info.nonManifoldEdges,'size',s.toArray().map(v=>v.toFixed(2)));
}
function nodeDefaults(){return {diameter:8,pitch:1.25,length:20,segments:48,family:'metric',fit:'external',allowance:0};}
