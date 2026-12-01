import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
function test(name,g){ let c=g.clone(); for(const n of Object.keys(c.attributes)) if(n!=='position') c.deleteAttribute(n); c.clearGroups(); const w=mergeVertices(c,1e-4); console.log(name,'inIndex',!!c.index,'outIndex',!!w.index,'verts',w.attributes.position.count,'indexCount',w.index?w.index.count:0); }
test('box',new THREE.BoxGeometry(20,20,20));
const shape=new THREE.Shape(); shape.moveTo(0,0); shape.lineTo(0,-2); shape.lineTo(2,0); shape.closePath();
const ext=new THREE.ExtrudeGeometry(shape,{depth:22,bevelEnabled:false,curveSegments:1,steps:1});
test('extrude',ext);
const cyl=new THREE.CylinderGeometry(1,1,2,8); test('cyl',cyl);
