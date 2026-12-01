import * as THREE from 'three';
import fs from 'node:fs';
import { BoxGeometry } from 'three';
import { initCsg, subtractSolids } from './src/core/csg.js';
import { collectFace, buildChamferCutters, faceHighlightGeometry } from './src/core/faces.js';
import { inspectModel, triangleCount, meshVolume } from './src/core/analysis.js';
await initCsg(fs.readFileSync('node_modules/manifold-3d/manifold.wasm'));
const geo = new BoxGeometry(20,20,20);
const pos=geo.attributes.position, idx=geo.index;
let topTri=-1;
for(let t=0;t<idx.count/3;t++){const a=new THREE.Vector3().fromBufferAttribute(pos,idx.getX(t*3));const b=new THREE.Vector3().fromBufferAttribute(pos,idx.getX(t*3+1));const c=new THREE.Vector3().fromBufferAttribute(pos,idx.getX(t*3+2));const n=new THREE.Vector3().subVectors(b,a).cross(new THREE.Vector3().subVectors(c,a)).normalize();if(n.z>0.99){topTri=t;break;}}
console.log('topTri',topTri);
const face=collectFace(geo,new THREE.Matrix4(),topTri);
console.log('face',face && {area:face.area,boundary:face.boundary.length,maxWidth:face.maxWidth,normal:face.normal.toArray()});
if(face){
 const {cutters,width}=buildChamferCutters(face,2);
 console.log('cutters',cutters.length,'width',width);
 const result=subtractSolids(geo,cutters);
 console.log('result',triangleCount(result),'vol',meshVolume(result).toFixed(1),JSON.stringify(inspectModel([result])));
 result.dispose(); cutters.forEach(c=>c.dispose());
}
