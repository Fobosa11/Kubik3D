import assert from 'node:assert/strict';
import fs from 'node:fs';
import zlib from 'node:zlib';
import * as THREE from 'three';
import { STLLoader } from 'three/addons/loaders/STLLoader.js';
import { initCsg } from '../src/core/csg.js';
import { createShapeNode, getBaseGeometry } from '../src/core/shapes.js';
import { inspectModel, meshVolume } from '../src/core/analysis.js';
import { HOSE_STL_PARTS } from '../src/assets/hose-parts.js';
import { roundedContour, resolveSketchPolygons, sketchLayers, createSketchPreset, SKETCH_PRESETS } from '../src/core/sketch.js';

await initCsg(fs.readFileSync('node_modules/manifold-3d/manifold.wasm'));
const assets=new Map();
const geom=(kind,params={})=>getBaseGeometry(createShapeNode(kind,{params}),assets);
const size=(g)=>{g.computeBoundingBox();return g.boundingBox.getSize(new THREE.Vector3());};

// Болт должен быть сплошным, без открытой полости снизу.
const bolt=geom('bolt',{diameter:6,length:20,headHeight:3});
const boltInfo=inspectModel([bolt]);
assert.equal(boltInfo.openEdges,0,'болт: открытые рёбра');
assert.equal(boltInfo.nonManifoldEdges,0,'болт: неманифолд');
assert.equal(boltInfo.shells,1,'болт: одна оболочка');
assert.ok(meshVolume(bolt)>700,'болт: сплошной объём');

// Уголок: отверстия на полках, единый водонепроницаемый меш.
for (const count of [1,2,4]) {
  const bracket=geom('bracket',{holeCount:count,holeSpacing:10});
  const info=inspectModel([bracket]);
  assert.equal(info.openEdges,0,`уголок ${count}: открытые рёбра`);
  assert.equal(info.nonManifoldEdges,0,`уголок ${count}: неманифолд`);
  assert.equal(info.shells,1,`уголок ${count}: оболочки`);
}

// 2D-скетч: слои, булевы операции, Безье, внешний/внутренний контур.
const rect={op:'union',points:[[-20,-12],[20,-12],[20,12],[-20,12]],radii:[]};
const circle=createSketchPreset('circle');
circle.op='subtract';
circle.points=circle.points.map(([x,y])=>[x*2/3,y*2/3]);
const base={profile:'layers',operation:'extrude',height:8,layers:[rect,circle]};
const sketch=geom('sketch',base);
const skInfo=inspectModel([sketch]);
assert.equal(skInfo.openEdges,0); assert.equal(skInfo.nonManifoldEdges,0);
assert.ok(meshVolume(sketch)>5800 && meshVolume(sketch)<6200,'скетч: вычтено отверстие');
assert.equal(resolveSketchPolygons(sketchLayers({profile:'layers',layers:[rect,circle]})).length,1);
const rounded=roundedContour(rect.points,[8,8,8,8],6);
assert.ok(rounded.length>4,'Безье добавляет сегменты');
const roundedMesh=geom('sketch',{profile:'layers',operation:'extrude',height:8,layers:[{...rect,radii:[8,8,8,8]}]});
assert.equal(inspectModel([roundedMesh]).openEdges,0);
const outer=geom('sketch',{profile:'layers',operation:'extrude',height:8,layers:[rect,circle,{op:'outer',points:rect.points,radii:[]}]});
assert.ok(Math.abs(meshVolume(outer)-7680)<1,'внешний контур заполняет отверстия');
const inner=geom('sketch',{profile:'layers',operation:'extrude',height:8,layers:[rect,circle,{op:'inner',points:rect.points,radii:[]}]});
assert.ok(meshVolume(inner)>1000 && meshVolume(inner)<1800,'внутренний контур оставляет тело отверстия');
assert.ok(SKETCH_PRESETS.length>=8,'пресетов 2D не меньше 8');

// Встроенные STL быстросъёмов распаковываются и имеют корректные габариты.
for (const part of HOSE_STL_PARTS) {
  const raw=zlib.gunzipSync(Buffer.from(part.data,'base64'));
  const mesh=new STLLoader().parse(raw.buffer.slice(raw.byteOffset,raw.byteOffset+raw.byteLength));
  const info=inspectModel([mesh]);
  assert.ok(mesh.attributes.position.count>0,`${part.id}: пустой STL`);
  assert.ok(info.openEdges===0,`${part.id}: открытые рёбра`);
  mesh.dispose();
}
console.log(`v2.2 core: болт, уголок, слои скетча, Безье, внешний/внутренний контур, ${HOSE_STL_PARTS.length} STL — OK`);



