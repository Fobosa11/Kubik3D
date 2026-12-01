import * as THREE from 'three';
import fs from 'node:fs';
import { createShapeNode, getBaseGeometry } from './src/core/shapes.js';
import { initCsg, subtractSolids } from './src/core/csg.js';
import { collectFace, buildChamferCutters } from './src/core/faces.js';
import { inspectModel, triangleCount } from './src/core/analysis.js';
await initCsg(fs.readFileSync('node_modules/manifold-3d/manifold.wasm'));
const geo=getBaseGeometry(createShapeNode('tube'),new Map()); const pos=geo.attributes.position, idx=geo.index; const n3=idx?idx.count/3:pos.count/3;
let top=-1; for(let t=0;t<n3;t++){const ai=idx?idx.getX(t*3):t*3,bi=idx?idx.getX(t*3+1):t*3+1,ci=idx?idx.getX(t*3+2):t*3+2;const a=new THREE.Vector3().fromBufferAttribute(pos,ai),b=new THREE.Vector3().fromBufferAttribute(pos,bi),c=new THREE.Vector3().fromBufferAttribute(pos,ci);const n=new THREE.Vector3().subVectors(b,a).cross(new THREE.Vector3().subVectors(c,a)).normalize();if(n.z>.999){top=t;break;}}
const face=collectFace(geo,new THREE.Matrix4(),top);
for (const w of [0.5,1,2]) { face.maxWidth=w; const built=buildChamferCutters(face,w); try{const r=subtractSolids(geo,built.cutters);const info=inspectModel([r]);console.log('w',w,'actual',built.width,'loops',built.loops,'tris',triangleCount(r),'open',info.openEdges,'nm',info.nonManifoldEdges,'vol',info.volume.toFixed(1));r.dispose();}catch(e){console.log('w',w,'ERR',e.message)} built.cutters.forEach(c=>c.dispose()); }
