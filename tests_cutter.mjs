import * as THREE from 'three';
import fs from 'node:fs';
import { BoxGeometry } from 'three';
import { initCsg } from './src/core/csg.js';
import { collectFace, buildChamferCutters } from './src/core/faces.js';
import { inspectModel, triangleCount } from './src/core/analysis.js';
await initCsg(fs.readFileSync('node_modules/manifold-3d/manifold.wasm'));
const geo=new BoxGeometry(20,20,20); const pos=geo.attributes.position, idx=geo.index;
let top=-1; for(let t=0;t<idx.count/3;t++){const a=new THREE.Vector3().fromBufferAttribute(pos,idx.getX(t*3)),b=new THREE.Vector3().fromBufferAttribute(pos,idx.getX(t*3+1)),c=new THREE.Vector3().fromBufferAttribute(pos,idx.getX(t*3+2));const n=new THREE.Vector3().subVectors(b,a).cross(new THREE.Vector3().subVectors(c,a)).normalize();if(n.z>.99){top=t;break;}}
const face=collectFace(geo,new THREE.Matrix4(),top);
const {cutters}=buildChamferCutters(face,2);
cutters.forEach((c,i)=>{c.computeBoundingBox(); const info=inspectModel([c]); console.log(i,'tris',triangleCount(c),'open',info.openEdges,'nm',info.nonManifoldEdges,'bbox',c.boundingBox.min.toArray().map(v=>v.toFixed(2)),c.boundingBox.max.toArray().map(v=>v.toFixed(2)),JSON.stringify(info));});
