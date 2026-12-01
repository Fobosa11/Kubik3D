import * as THREE from 'three';
import fs from 'node:fs';
import { createShapeNode, getBaseGeometry } from './src/core/shapes.js';
import { initCsg, subtractSolids } from './src/core/csg.js';
import { collectFace, buildChamferCutters } from './src/core/faces.js';
import { inspectModel, triangleCount, meshVolume } from './src/core/analysis.js';
await initCsg(fs.readFileSync('node_modules/manifold-3d/manifold.wasm'));
for (const kind of ['tube','cylinder','prism','thread']) {
  const node=createShapeNode(kind); const geo=getBaseGeometry(node,new Map()); const pos=geo.attributes.position, idx=geo.index;
  let top=-1;
  const tCount=idx?idx.count/3:pos.count/3;
  for(let t=0;t<tCount;t++){const ai=idx?idx.getX(t*3):t*3,bi=idx?idx.getX(t*3+1):t*3+1,ci=idx?idx.getX(t*3+2):t*3+2;const a=new THREE.Vector3().fromBufferAttribute(pos,ai),b=new THREE.Vector3().fromBufferAttribute(pos,bi),c=new THREE.Vector3().fromBufferAttribute(pos,ci);const n=new THREE.Vector3().subVectors(b,a).cross(new THREE.Vector3().subVectors(c,a));if(n.lengthSq()<1e-12)continue;n.normalize();if(n.z>0.995){top=t;break;}}
  if(top<0){console.log(kind,'no top face');continue;}
  const face=collectFace(geo,new THREE.Matrix4(),top);
  if(!face){console.log(kind,'no face');continue;}
  const {cutters,width,loops}=buildChamferCutters(face, Math.min(1,face.maxWidth));
  let result=null;
  try { result=subtractSolids(geo,cutters); } catch(e){ console.log(kind,'ERR',e.message); }
  const info=result?inspectModel([result]):null;
  console.log(kind.padEnd(9),'faceArea',face.area.toFixed(1),'loops',loops,'width',width.toFixed(2),'tris',result?triangleCount(result):0,'open',info?.openEdges,'nm',info?.nonManifoldEdges,'vol',result?meshVolume(result).toFixed(1):'-');
  cutters.forEach(c=>c.dispose()); if(result) result.dispose();
}
