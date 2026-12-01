import * as THREE from 'three';
import fs from 'node:fs';
import { createShapeNode, getBaseGeometry } from './src/core/shapes.js';
import { initCsg, subtractSolids } from './src/core/csg.js';
import { collectFace, buildChamferCutters } from './src/core/faces.js';
import { inspectModel, triangleCount } from './src/core/analysis.js';
await initCsg(fs.readFileSync('node_modules/manifold-3d/manifold.wasm'));
const node=createShapeNode('tube'); const geo=getBaseGeometry(node,new Map()); const pos=geo.attributes.position, idx=geo.index;
const tCount=idx?idx.count/3:pos.count/3;
let top=-1; for(let t=0;t<tCount;t++){const ai=idx?idx.getX(t*3):t*3,bi=idx?idx.getX(t*3+1):t*3+1,ci=idx?idx.getX(t*3+2):t*3+2;const a=new THREE.Vector3().fromBufferAttribute(pos,ai),b=new THREE.Vector3().fromBufferAttribute(pos,bi),c=new THREE.Vector3().fromBufferAttribute(pos,ci);const n=new THREE.Vector3().subVectors(b,a).cross(new THREE.Vector3().subVectors(c,a)).normalize();if(n.z>.999){top=t;break;}}
const face=collectFace(geo,new THREE.Matrix4(),top);
const built=buildChamferCutters(face,0.24);
console.log('face boundary',face.boundary.length,'cutters',built.cutters.length,'width',built.width);
built.cutters.forEach((c,i)=>{c.computeBoundingBox();const info=inspectModel([c]); console.log('cutter',i,'tris',triangleCount(c),'open',info.openEdges,'nm',info.nonManifoldEdges,'vol',info.volume.toFixed(2),'bbox',c.boundingBox.min.toArray().map(v=>v.toFixed(2)),c.boundingBox.max.toArray().map(v=>v.toFixed(2)));});
for(let k=0;k<built.cutters.length;k++){try{const r=subtractSolids(geo,[built.cutters[k]]);const info=inspectModel([r]);console.log('subtract',k,'tris',triangleCount(r),'open',info.openEdges,'nm',info.nonManifoldEdges);r.dispose();}catch(e){console.log('subtract',k,'ERR',e.message);}}
built.cutters.forEach(c=>c.dispose());
