import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import { evaluateGroupResult } from './core/csg.js';
import { collectFace, faceEdgesGeometry, faceHighlightGeometry } from './core/faces.js';
import { nodeBBox, selectedNodes } from './core/project.js';
import { getBaseGeometry } from './core/shapes.js';
import {
  DEG,
  collectTree,
  nodeMatrix,
  setNodeFromMatrix,
  worldMatrix,
} from './core/util.js';

const ACCENT = 0xff8a3d;

const GRID_VERTEX = `
varying vec3 vWorld;
void main() {
  vWorld = (modelMatrix * vec4(position, 1.0)).xyz;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const GRID_FRAGMENT = `
uniform float uCell;
uniform vec3 uMinor;
uniform vec3 uMajor;
uniform float uOpacity;
varying vec3 vWorld;

float gridLine(vec2 p, float scale) {
  vec2 coord = p / scale;
  vec2 grid = abs(fract(coord - 0.5) - 0.5) / fwidth(coord);
  return 1.0 - min(min(grid.x, grid.y), 1.0);
}

void main() {
  vec2 p = vWorld.xy;
  float minor = gridLine(p, uCell);
  float major = gridLine(p, uCell * 10.0);
  float fade = 1.0 - smoothstep(170.0, 430.0, length(p));
  float axisX = 1.0 - smoothstep(0.0, max(fwidth(p.y) * 1.6, 0.015), abs(p.y));
  float axisY = 1.0 - smoothstep(0.0, max(fwidth(p.x) * 1.6, 0.015), abs(p.x));
  vec3 color = mix(uMinor, uMajor, major * 0.85);
  color = mix(color, vec3(0.86, 0.38, 0.32), axisX * 0.9);
  color = mix(color, vec3(0.38, 0.82, 0.5), axisY * 0.9);
  float alpha = max(minor * 0.15, major * 0.42);
  alpha = max(alpha, max(axisX, axisY) * 0.6);
  alpha *= fade * uOpacity;
  if (alpha < 0.008) discard;
  gl_FragColor = vec4(color, alpha);
}`;

export class Viewer {
  constructor(canvas, app) {
    this.canvas = canvas;
    this.app = app;
    this.objects = new Map();
    this.meshList = [];
    this.selectionEdges = [];
    this.selectionBox = null;
    this.multiPivot = null;
    this.multiData = null;
    this.orthographic = false;
    this.tween = null;
    this.lastFrame = performance.now();
    this.fpsFrames = 0;
    this.fpsTime = performance.now();
    this.faceMode = false;
    this.faceOverlay = null;

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;

    this.scene = new THREE.Scene();

    this.perspective = new THREE.PerspectiveCamera(42, 1, 0.1, 6000);
    this.perspective.up.set(0, 0, 1);
    this.perspective.position.set(205, -235, 185);
    this.orthoCamera = null;
    this.camera = this.perspective;

    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.target.set(0, 0, 12);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.085;
    this.controls.screenSpacePanning = true;
    this.controls.minDistance = 18;
    this.controls.maxDistance = 2200;
    this.controls.maxPolarAngle = Math.PI - 0.0001;
    this.controls.minPolarAngle = 0.0001;
    this.controls.zoomToCursor = true;
    this.controls.mouseButtons = {
      LEFT: THREE.MOUSE.ROTATE,
      MIDDLE: THREE.MOUSE.DOLLY,
      RIGHT: THREE.MOUSE.PAN,
    };
    this.controls.update();
    this.viewCube = document.querySelector('.viewcube');
    this.buildViewCube();

    this.gizmo = new TransformControls(this.camera, canvas);
    this.gizmo.setSize(0.82);
    this.gizmo.space = 'world';
    this.gizmo.mode = 'translate';
    this.scene.add(this.gizmo.getHelper());
    this.gizmo.getHelper().visible = false;

    this.raycaster = new THREE.Raycaster();
    this.pointer = new THREE.Vector2();
    this._pointerDown = null;
    this.measureMode = false;
    this.measurePoints = [];
    this.measureGroup = null;
    this.measureMidpoint = null;
    this.measureSnap = null;
    this.measureLabelElement = document.getElementById('measure-label');

    this.buildLights();
    this.buildEnvironment();
    this.bindEvents();
    this.resize();

    this.animate = this.animate.bind(this);
    requestAnimationFrame(this.animate);
  }

  buildLights() {
    const hemi = new THREE.HemisphereLight(0xc7dbff, 0x1b1f26, 1.35);
    this.scene.add(hemi);

    const key = new THREE.DirectionalLight(0xfff1df, 2.5);
    key.position.set(190, -230, 330);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    key.shadow.camera.left = -320;
    key.shadow.camera.right = 320;
    key.shadow.camera.top = 320;
    key.shadow.camera.bottom = -320;
    key.shadow.camera.near = 10;
    key.shadow.camera.far = 1200;
    key.shadow.bias = -0.0007;
    key.shadow.normalBias = 0.35;
    key.target.position.set(0, 0, 0);
    this.scene.add(key);
    this.scene.add(key.target);
    this.keyLight = key;

    const fill = new THREE.DirectionalLight(0x82a6ff, 0.65);
    fill.position.set(-220, 180, 160);
    this.scene.add(fill);

    const rim = new THREE.DirectionalLight(0xffb37a, 0.4);
    rim.position.set(-40, 260, 120);
    this.scene.add(rim);
  }

  buildEnvironment() {
    this.environment = new THREE.Group();
    this.scene.add(this.environment);

    const bed = this.app.project.bed;
    this.plateMaterial = new THREE.MeshStandardMaterial({
      color: 0x121821,
      roughness: 0.94,
      metalness: 0.04,
    });
    this.plate = new THREE.Mesh(new THREE.PlaneGeometry(bed.x, bed.y), this.plateMaterial);
    this.plate.position.z = 0;
    this.plate.receiveShadow = true;
    this.environment.add(this.plate);

    this.bedLine = new THREE.LineLoop(
      new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(-bed.x / 2, -bed.y / 2, 0.16),
        new THREE.Vector3(bed.x / 2, -bed.y / 2, 0.16),
        new THREE.Vector3(bed.x / 2, bed.y / 2, 0.16),
        new THREE.Vector3(-bed.x / 2, bed.y / 2, 0.16),
      ]),
      new THREE.LineBasicMaterial({
        color: 0x49566d,
        transparent: true,
        opacity: 0.9,
      }),
    );
    this.environment.add(this.bedLine);

    this.cornerGroup = new THREE.Group();
    this.environment.add(this.cornerGroup);

    this.volumeGroup = new THREE.Group();
    this.environment.add(this.volumeGroup);

    this.grid = new THREE.Mesh(
      new THREE.PlaneGeometry(1100, 1100),
      new THREE.ShaderMaterial({
        uniforms: {
          uCell: { value: 1 },
          uMinor: { value: new THREE.Color(0x3b475c) },
          uMajor: { value: new THREE.Color(0x5c6a83) },
          uOpacity: { value: 1 },
        },
        vertexShader: GRID_VERTEX,
        fragmentShader: GRID_FRAGMENT,
        transparent: true,
        depthWrite: false,
      }),
    );
    this.grid.position.z = this.app.project.workplane + 0.03;
    this.grid.renderOrder = 1;
    this.environment.add(this.grid);

    this.shadowPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(1000, 1000),
      new THREE.ShadowMaterial({ opacity: 0.26, depthWrite: false }),
    );
    this.shadowPlane.position.z = this.app.project.workplane + 0.015;
    this.shadowPlane.receiveShadow = true;
    this.shadowPlane.renderOrder = -11;
    this.environment.add(this.shadowPlane);

    this.rebuildBedDetails();
  }

  rebuildBedDetails() {
    const bed = this.app.project.bed;
    this.plate.geometry.dispose();
    this.plate.geometry = new THREE.PlaneGeometry(bed.x, bed.y);
    this.bedLine.geometry.dispose();
    this.bedLine.geometry = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(-bed.x / 2, -bed.y / 2, 0.16),
      new THREE.Vector3(bed.x / 2, -bed.y / 2, 0.16),
      new THREE.Vector3(bed.x / 2, bed.y / 2, 0.16),
      new THREE.Vector3(-bed.x / 2, bed.y / 2, 0.16),
    ]);

    for (const child of [...this.cornerGroup.children]) {
      child.geometry.dispose();
      child.material.dispose();
      this.cornerGroup.remove(child);
    }
    const material = new THREE.LineBasicMaterial({
      color: 0x6b7a93,
      transparent: true,
      opacity: 0.5,
    });
    const length = Math.min(bed.x, bed.y) * 0.055;
    const z = 0.18;
    const corners = [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ];
    for (const [sx, sy] of corners) {
      const x = (sx * bed.x) / 2;
      const y = (sy * bed.y) / 2;
      const points = [
        new THREE.Vector3(x - sx * length, y, z),
        new THREE.Vector3(x, y, z),
        new THREE.Vector3(x, y - sy * length, z),
      ];
      const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(points), material);
      this.cornerGroup.add(line);
    }

    for (const child of [...this.volumeGroup.children]) {
      child.geometry.dispose();
      child.material.dispose();
      this.volumeGroup.remove(child);
    }
    const box = new THREE.BoxGeometry(bed.x, bed.y, bed.z);
    box.translate(0, 0, bed.z / 2);
    const edges = new THREE.EdgesGeometry(box, 15);
    box.dispose();
    const volume = new THREE.LineSegments(
      edges,
      new THREE.LineBasicMaterial({
        color: 0x34425a,
        transparent: true,
        opacity: 0.55,
      }),
    );
    this.volumeGroup.add(volume);
    this.volumeGroup.visible = Boolean(this.app.project.showBedVolume);
  }

  updateBed() {
    this.rebuildBedDetails();
  }

  updateWorkplane() {
    const z = this.app.project.workplane;
    this.grid.position.z = z + 0.03;
    this.shadowPlane.position.z = z + 0.015;
  }

  setGridVisible(visible) {
    this.grid.visible = visible;
  }

  sync() {
    const assets = this.app.assets;
    const seen = new Set();
    const euler = new THREE.Euler();
    const quat = new THREE.Quaternion();

    for (const node of this.app.project.nodes) {
      if (node.visible === false) continue;
      let geometry = null;
      let phantom = false;
      if (node.type === 'group') {
        try {
          const result = evaluateGroupResult(node, assets);
          if (!result) continue;
          geometry = result.geometry;
          phantom = !result.hasSolid;
        } catch (error) {
          console.warn(`Не удалось вычислить группу «${node.name}»`, error);
          this.lastCsgError = error;
          continue;
        }
      } else {
        try {
          geometry = getBaseGeometry(node, assets);
        } catch (error) {
          console.warn(`Не удалось построить объект «${node.name}»`, error);
          this.lastCsgError = error;
          continue;
        }
        if (!geometry) continue;
      }
      if (!geometry) continue;
      seen.add(node.id);

      let mesh = this.objects.get(node.id);
      if (!mesh) {
        const material = this.createMaterial(node, phantom);
        mesh = new THREE.Mesh(geometry, material);
        mesh.userData.nodeId = node.id;
        mesh.castShadow = !node.isHole && !phantom;
        mesh.receiveShadow = false;
        this.scene.add(mesh);
        this.objects.set(node.id, mesh);
      }
      if (mesh.geometry !== geometry) {
        mesh.geometry = geometry;
        this.removeEdgesFromMesh(mesh);
      }
      mesh.position.set(node.pos[0], node.pos[1], node.pos[2]);
      quat.setFromEuler(euler.set(node.rot[0] * DEG, node.rot[1] * DEG, node.rot[2] * DEG, 'XYZ'));
      mesh.quaternion.copy(quat);
      mesh.scale.set(node.scale[0], node.scale[1], node.scale[2]);
      mesh.visible = true;
      mesh.castShadow = !node.isHole && !phantom;
      this.updateMaterial(mesh.material, node, phantom);
    }

    for (const [id, mesh] of [...this.objects]) {
      if (seen.has(id)) continue;
      this.scene.remove(mesh);
      mesh.material.dispose();
      this.objects.delete(id);
    }

    this.meshList = [...this.objects.values()];
    this.updateSelectionVisuals();
    this.updateStats();
  }

  createMaterial(node, phantom) {
    const hole = node.isHole || phantom;
    const alpha = Math.max(0, Math.min(1, Number(node.opacity ?? 1)));
    if (hole) {
      return new THREE.MeshStandardMaterial({
        color: 0x91a3bd,
        roughness: 0.62,
        metalness: 0.02,
        transparent: true,
        opacity: 0.3 * alpha,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
    }
    return new THREE.MeshStandardMaterial({
      color: new THREE.Color(node.color || '#f2a65a'),
      roughness: 0.58,
      metalness: 0.03,
      flatShading: node.kind === 'mesh',
      transparent: alpha < 0.999,
      opacity: alpha,
      depthWrite: alpha > 0.01,
    });
  }

  updateMaterial(material, node, phantom) {
    const hole = node.isHole || phantom;
    const selected = this.app.project.selection.includes(node.id);
    const alpha = Math.max(0, Math.min(1, Number(node.opacity ?? 1)));
    if (hole) {
      material.color.set(0x91a3bd);
      material.transparent = true;
      material.opacity = (selected ? 0.42 : 0.3) * alpha;
      material.depthWrite = false;
      material.emissive.set(0x000000);
      return;
    }
    material.color.set(node.color || '#f2a65a');
    material.flatShading = node.kind === 'mesh';
    const transparent = alpha < 0.999;
    if (material.transparent !== transparent) {
      material.transparent = transparent;
      material.needsUpdate = true;
    }
    material.opacity = alpha;
    material.depthWrite = alpha > 0.01;
    material.emissive.set(selected ? ACCENT : 0x000000);
    material.emissiveIntensity = selected ? 0.2 : 0;
    material.roughness = selected ? 0.46 : 0.58;
  }

  updateNodeMaterial(node) {
    const mesh = this.objects.get(node.id);
    if (mesh) this.updateMaterial(mesh.material, node, false);
  }

  updateSelectionVisuals() {
    for (const edge of this.selectionEdges) {
      if (edge.parent) edge.parent.remove(edge);
      edge.geometry.dispose();
      edge.material.dispose();
    }
    this.selectionEdges = [];
    if (this.selectionBox) {
      this.scene.remove(this.selectionBox);
      this.selectionBox.geometry.dispose();
      this.selectionBox.material.dispose();
      this.selectionBox = null;
    }

    const nodes = selectedNodes(this.app.project).filter((node) => this.objects.has(node.id));
    for (const node of nodes) {
      const mesh = this.objects.get(node.id);
      const triangles = mesh.geometry.index
        ? mesh.geometry.index.count / 3
        : mesh.geometry.attributes.position.count / 3;
      if (!mesh.geometry.attributes.position || triangles > 120000) continue;
      const edges = new THREE.EdgesGeometry(mesh.geometry, 32);
      const line = new THREE.LineSegments(
        edges,
        new THREE.LineBasicMaterial({
          color: node.isHole ? 0xb9c7db : ACCENT,
          transparent: true,
          opacity: node.isHole ? 0.5 : 0.8,
          depthWrite: false,
          depthTest: false,
        }),
      );
      line.userData.selectionEdge = true;
      mesh.add(line);
      this.selectionEdges.push(line);
    }

    if (nodes.length) {
      const { parent } = collectTree(this.app.project);
      const box = new THREE.Box3();
      for (const node of nodes) {
        const nodeBox = new THREE.Box3();
        nodeBBox(node, parent, this.app.assets, nodeBox);
        box.union(nodeBox);
      }
      if (!box.isEmpty()) {
        const helper = new THREE.Box3Helper(box, new THREE.Color(ACCENT));
        helper.material.transparent = true;
        helper.material.opacity = 0.32;
        helper.material.depthWrite = false;
        this.scene.add(helper);
        this.selectionBox = helper;
      }
    }

    this.updateGizmo();
  }

  removeEdgesFromMesh(mesh) {
    for (const child of [...mesh.children]) {
      if (!child.userData.selectionEdge) continue;
      mesh.remove(child);
      child.geometry.dispose();
      child.material.dispose();
    }
    this.selectionEdges = this.selectionEdges.filter((edge) => edge.parent);
  }

  updateGizmo() {
    if (this.gizmo.dragging) return;
    if (this.faceMode) {
      this.gizmo.detach();
      this.gizmo.getHelper().visible = false;
      return;
    }
    this.gizmo.detach();
    this.gizmo.getHelper().visible = false;
    if (this.multiPivot) {
      this.scene.remove(this.multiPivot);
      this.multiPivot = null;
      this.multiData = null;
    }

    const nodes = selectedNodes(this.app.project).filter((node) => this.objects.has(node.id));
    if (!nodes.length) return;

    if (nodes.length === 1) {
      const mesh = this.objects.get(nodes[0].id);
      this.gizmo.attach(mesh);
      this.gizmo.getHelper().visible = true;
      return;
    }

    const { parent } = collectTree(this.app.project);
    const box = new THREE.Box3();
    for (const node of nodes) {
      const nodeBox = new THREE.Box3();
      nodeBBox(node, parent, this.app.assets, nodeBox);
      box.union(nodeBox);
    }
    if (box.isEmpty()) return;
    const center = box.getCenter(new THREE.Vector3());
    const pivot = new THREE.Object3D();
    pivot.position.copy(center);
    this.scene.add(pivot);
    pivot.updateMatrixWorld(true);
    const pivotInverse = new THREE.Matrix4().copy(pivot.matrixWorld).invert();
    const locals = new Map();
    for (const node of nodes) {
      const world = worldMatrix(node, parent, new THREE.Matrix4());
      locals.set(node.id, new THREE.Matrix4().multiplyMatrices(pivotInverse, world));
    }
    this.multiPivot = pivot;
    this.multiData = {
      locals,
      nodes,
      size: box.getSize(new THREE.Vector3()).toArray(),
      lastScale: [1, 1, 1],
    };
    this.gizmo.attach(pivot);
    this.gizmo.getHelper().visible = true;
  }

  setMode(mode) {
    if (!['translate', 'rotate', 'scale'].includes(mode)) return;
    this.gizmo.mode = mode;
  }

  setSnap(step) {
    this.gizmo.translationSnap = step > 0 ? step : null;
    this.gizmo.rotationSnap = step > 0 ? Math.PI / 12 : null;
    this.grid.material.uniforms.uCell.value = step > 0 ? step : 1;
  }

  applyNodeTransform(node) {
    const mesh = this.objects.get(node.id);
    if (!mesh) return;
    mesh.position.set(node.pos[0], node.pos[1], node.pos[2]);
    mesh.quaternion.setFromEuler(
      new THREE.Euler(node.rot[0] * DEG, node.rot[1] * DEG, node.rot[2] * DEG, 'XYZ'),
    );
    mesh.scale.set(node.scale[0], node.scale[1], node.scale[2]);
  }

  beginGesture() {
    this._gestureChanged = true;
  }

  endGesture() {
    this.updateSelectionVisuals();
    this.app.finishGesture();
  }

  bindEvents() {
    const dom = this.canvas;
    this.gizmo.addEventListener('dragging-changed', (event) => {
      this.controls.enabled = !event.value;
      if (event.value) this.beginGesture();
      else this.endGesture();
    });
    this.gizmo.addEventListener('objectChange', () => {
      if (this.multiPivot) {
        if (this.gizmo.mode === 'scale' && this.app.project.snap > 0) {
          const sizes = this.multiData.size;
          for (let axis = 0; axis < 3; axis += 1) {
            const scale = this.multiPivot.scale.getComponent(axis);
            if (sizes[axis] > 0 && Math.abs(scale - this.multiData.lastScale[axis]) > 1e-8) {
              const snapped = Math.max(this.app.project.snap, Math.round((sizes[axis] * scale) / this.app.project.snap) * this.app.project.snap);
              this.multiPivot.scale.setComponent(axis, snapped / sizes[axis]);
            }
          }
          this.multiData.lastScale = this.multiPivot.scale.toArray();
        }
        this.multiPivot.updateMatrixWorld(true);
        const world = new THREE.Matrix4();
        for (const node of this.multiData.nodes) {
          const local = this.multiData.locals.get(node.id);
          world.multiplyMatrices(this.multiPivot.matrixWorld, local);
          setNodeFromMatrix(node, world);
          this.applyNodeTransform(node);
        }
      } else {
        const object = this.gizmo.object;
        if (!object) return;
        const node = this.app.project.nodes.find((item) => item.id === object.userData.nodeId);
        if (!node) return;
        if (this.gizmo.mode === 'scale' && this.app.project.snap > 0) {
          const geometry = object.geometry;
          if (geometry) {
            if (!geometry.boundingBox) geometry.computeBoundingBox();
            const dimensions = geometry.boundingBox.getSize(new THREE.Vector3());
            for (let axis = 0; axis < 3; axis += 1) {
              const base = dimensions.getComponent(axis);
              const scale = object.scale.getComponent(axis);
              if (base > 0 && Math.abs(scale - node.scale[axis]) > 1e-8) {
                const size = Math.max(this.app.project.snap, Math.round((base * scale) / this.app.project.snap) * this.app.project.snap);
                object.scale.setComponent(axis, size / base);
              }
            }
          }
        }
        node.pos = [object.position.x, object.position.y, object.position.z];
        const euler = new THREE.Euler().setFromQuaternion(object.quaternion, 'XYZ');
        node.rot = [euler.x / DEG, euler.y / DEG, euler.z / DEG];
        node.scale = [object.scale.x, object.scale.y, object.scale.z];
      }
      this.app.onLiveTransform();
    });
    this.gizmo.addEventListener('change', () => {
      this.app.requestRender();
    });

    dom.addEventListener('pointerdown', (event) => {
      if (event.button !== 0) return;
      this._pointerDown = { x: event.clientX, y: event.clientY };
    });
    dom.addEventListener('pointerup', (event) => {
      if (event.button !== 0 || !this._pointerDown) return;
      const start = this._pointerDown;
      this._pointerDown = null;
      const moved = Math.hypot(event.clientX - start.x, event.clientY - start.y);
      if (moved > 5) return;
      if (this.gizmo.dragging || this.gizmo.axis) return;
      if (this.measureMode) {
        this.pickMeasure(event);
        return;
      }
      this.pick(event);
    });
    dom.addEventListener('dblclick', (event) => {
      if (this.gizmo.dragging) return;
      const hits = this.raycast(event);
      if (!hits.length) return;
      if (!this.app.faceMode) this.app.setFaceMode(true);
      this.pickFace(event);
    });
    dom.addEventListener('pointerdown', () => {
      this.app.ui.dismissHint();
    }, { once: true });

    dom.addEventListener('contextmenu', (event) => event.preventDefault());

    this.controls.addEventListener('change', () => {
      this.updateViewCube();
      this.app.requestRender();
    });

    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(dom.parentElement || dom);
  }

  raycast(event) {
    const rect = this.canvas.getBoundingClientRect();
    this.pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointer, this.camera);
    // У отражённых объектов отрицательный масштаб переворачивает обход
    // треугольников, и Raycaster со стороной FrontSide пропускает видимую
    // грань. На время луча включаем DoubleSide и затем возвращаем как было.
    const sides = this.meshList.map((mesh) => mesh.material.side);
    for (const mesh of this.meshList) mesh.material.side = THREE.DoubleSide;
    try {
      return this.raycaster.intersectObjects(this.meshList, false);
    } finally {
      this.meshList.forEach((mesh, index) => {
        mesh.material.side = sides[index];
      });
    }
  }

  setMeasureMode(active) {
    this.measureMode = Boolean(active);
    this.measurePoints = [];
    this.clearMeasure();
    this.canvas.style.cursor = this.measureMode ? 'crosshair' : '';
    if (this.controls) this.controls.enableRotate = !this.measureMode;
    if (this.gizmo) {
      this.gizmo.enabled = !this.measureMode;
      if (this.measureMode) this.gizmo.getHelper().visible = false;
      else this.updateSelectionVisuals();
    }
  }

  clearMeasure() {
    if (this.measureGroup) {
      this.scene.remove(this.measureGroup);
      for (const child of this.measureGroup.children) {
        child.geometry?.dispose();
        child.material?.dispose();
      }
      this.measureGroup = null;
    }
    this.measureMidpoint = null;
    this.measureSnap = null;
    if (this.measureLabelElement) {
      this.measureLabelElement.classList.add('hidden');
      this.measureLabelElement.textContent = '';
    }
  }

  measurePoint(event) {
    const hits = this.raycast(event);
    if (hits.length) {
      const vertex = this.nearestVertex(hits[0].object);
      if (vertex) return { point: vertex, snap: 'vertex' };
      if (hits[0].point) return { point: hits[0].point.clone(), snap: 'surface' };
    }
    const point = new THREE.Vector3();
    const plane = new THREE.Plane(
      new THREE.Vector3(0, 0, 1),
      -this.app.project.workplane,
    );
    if (!this.raycaster.ray.intersectPlane(plane, point)) return null;
    const step = Number(this.app.project.snap) || 0;
    if (step > 0) {
      point.x = Math.round(point.x / step) * step;
      point.y = Math.round(point.y / step) * step;
    }
    point.z = this.app.project.workplane;
    return { point, snap: step > 0 ? 'grid' : 'plane' };
  }

  nearestVertex(mesh, threshold = 0.035) {
    const positions = mesh?.geometry?.attributes?.position;
    if (!positions) return null;
    let bestDistance = threshold;
    let best = null;
    const local = new THREE.Vector3();
    const world = new THREE.Vector3();
    const projected = new THREE.Vector3();
    for (let index = 0; index < positions.count; index += 1) {
      local.fromBufferAttribute(positions, index);
      world.copy(local).applyMatrix4(mesh.matrixWorld);
      projected.copy(world).project(this.camera);
      const distance = Math.hypot(
        projected.x - this.pointer.x,
        projected.y - this.pointer.y,
      );
      if (distance < bestDistance) {
        bestDistance = distance;
        best = world.clone();
      }
    }
    return best;
  }

  pickMeasure(event) {
    const snapped = this.measurePoint(event);
    if (!snapped) return;
    const point = snapped.point;
    if (this.measurePoints.length >= 2) {
      this.measurePoints = [];
      this.clearMeasure();
    }
    this.measurePoints.push(point);
    if (this.measurePoints.length < 2) {
      this.measureSnap = snapped.snap;
      if (this.measureLabelElement) {
        this.measureLabelElement.classList.remove('hidden');
        this.measureLabelElement.textContent = 'выберите вторую точку';
        this.measureMidpoint = point.clone();
      }
      return;
    }
    const [a, b] = this.measurePoints;
    const distance = a.distanceTo(b);
    const geometry = new THREE.BufferGeometry().setFromPoints([a, b]);
    const line = new THREE.Line(
      geometry,
      new THREE.LineBasicMaterial({ color: 0x8fe3d3, depthTest: false }),
    );
    line.renderOrder = 30;
    const group = new THREE.Group();
    group.add(line);
    for (const endpoint of [a, b]) {
      const sphere = new THREE.Mesh(
        new THREE.SphereGeometry(0.55, 10, 8),
        new THREE.MeshBasicMaterial({ color: 0x8fe3d3, depthTest: false }),
      );
      sphere.position.copy(endpoint);
      sphere.renderOrder = 31;
      group.add(sphere);
    }
    this.scene.add(group);
    this.measureGroup = group;
    this.measureMidpoint = a.clone().add(b).multiplyScalar(0.5);
    const snapLabel = snapped.snap === 'vertex' || this.measureSnap === 'vertex'
      ? ' · вершина'
      : snapped.snap === 'grid' || this.measureSnap === 'grid'
        ? ' · сетка'
        : '';
    if (this.measureLabelElement) {
      this.measureLabelElement.textContent = `${distance.toFixed(2)} мм${snapLabel}`;
      this.measureLabelElement.classList.remove('hidden');
    }
    this.updateMeasureLabel();
  }

  updateMeasureLabel() {
    if (!this.measureLabelElement || !this.measureMidpoint) return;
    const projected = this.measureMidpoint.clone().project(this.camera);
    const rect = this.canvas.getBoundingClientRect();
    const parent = this.canvas.parentElement.getBoundingClientRect();
    this.measureLabelElement.style.left = `${rect.left - parent.left + (projected.x * 0.5 + 0.5) * rect.width}px`;
    this.measureLabelElement.style.top = `${rect.top - parent.top + (-projected.y * 0.5 + 0.5) * rect.height}px`;
  }

  pick(event) {
    if (this.app.faceMode) {
      this.pickFace(event);
      return;
    }
    const hits = this.raycast(event);
    for (const hit of hits) {
      if (!hit.object.visible) continue;
      const id = hit.object.userData.nodeId;
      if (!id) continue;
      const additive = event.shiftKey || event.ctrlKey || event.metaKey;
      this.app.select([id], additive);
      return;
    }
    if (!event.shiftKey) this.app.select([]);
  }

  pickFace(event) {
    const hits = this.raycast(event);
    for (const hit of hits) {
      if (!hit.object.visible || hit.faceIndex === undefined) continue;
      const nodeId = hit.object.userData.nodeId;
      if (!nodeId) continue;
      const face = collectFace(hit.object.geometry, hit.object.matrixWorld, hit.faceIndex);
      if (!face || face.area < 0.05) {
        this.app.toast('Грань слишком маленькая или не плоская', 'info');
        return;
      }
      this.app.setFaceSelection(face, nodeId, event.shiftKey);
      return;
    }
    this.app.clearFaceSelection();
    this.clearFaceHighlight();
  }

  setFaceMode(active) {
    this.faceMode = Boolean(active);
    this.canvas.style.cursor = this.faceMode ? 'crosshair' : '';
    if (!this.faceMode) this.clearFaceHighlight();
    this.updateSelectionVisuals();
  }

  highlightFaces(faces) {
    this.clearFaceHighlight();
    if (!faces || !faces.length) return;
    const group = new THREE.Group();
    for (const face of faces) {
      const mesh = new THREE.Mesh(
        faceHighlightGeometry(face),
        new THREE.MeshBasicMaterial({
          color: 0xffa35f,
          transparent: true,
          opacity: 0.34,
          depthWrite: false,
          depthTest: false,
          side: THREE.DoubleSide,
        }),
      );
      mesh.renderOrder = 20;
      group.add(mesh);

      const lines = new THREE.LineSegments(
        faceEdgesGeometry(face),
        new THREE.LineBasicMaterial({
          color: 0xffc08a,
          transparent: true,
          opacity: 0.95,
          depthWrite: false,
          depthTest: false,
        }),
      );
      lines.renderOrder = 21;
      group.add(lines);
    }
    this.scene.add(group);
    this.faceOverlay = group;
  }

  highlightFace(face) {
    this.highlightFaces(face ? [face] : []);
  }

  clearFaceHighlight() {
    if (!this.faceOverlay) return;
    for (const child of [...this.faceOverlay.children]) {
      if (child.geometry) child.geometry.dispose();
      if (child.material) child.material.dispose();
    }
    this.scene.remove(this.faceOverlay);
    this.faceOverlay = null;
  }

  resize() {
    const parent = this.canvas.parentElement;
    if (!parent) return;
    const width = Math.max(1, parent.clientWidth);
    const height = Math.max(1, parent.clientHeight);
    this.viewWidth = width;
    this.viewHeight = height;
    this.renderer.setSize(width, height, false);
    if (this.camera.isPerspectiveCamera) {
      this.camera.aspect = width / height;
      this.camera.updateProjectionMatrix();
    } else {
      const top = this.camera.top;
      this.camera.left = -top * (width / height);
      this.camera.right = top * (width / height);
      this.camera.updateProjectionMatrix();
    }
  }

  toggleOrthographic() {
    const target = this.controls.target.clone();
    const distance = this.camera.position.distanceTo(target);
    const aspect = (this.viewWidth || 1) / (this.viewHeight || 1);
    if (!this.orthographic) {
      const halfHeight = distance * Math.tan((this.perspective.fov * DEG) / 2);
      const cam = new THREE.OrthographicCamera(
        -halfHeight * aspect,
        halfHeight * aspect,
        halfHeight,
        -halfHeight,
        0.1,
        6000,
      );
      cam.up.set(0, 0, 1);
      cam.position.copy(this.camera.position);
      cam.lookAt(target);
      cam.updateProjectionMatrix();
      this.orthoCamera = cam;
      this.camera = cam;
      this.orthographic = true;
    } else {
      const cam = this.perspective;
      cam.up.set(0, 0, 1);
      cam.position.copy(this.camera.position);
      cam.lookAt(target);
      cam.aspect = aspect;
      cam.updateProjectionMatrix();
      this.camera = cam;
      this.orthographic = false;
    }
    this.controls.object = this.camera;
    this.gizmo.camera = this.camera;
    this.controls.update();
    this.app.requestRender();
    return this.orthographic;
  }

  frameBox(box, direction = new THREE.Vector3(1, -1, 0.8), duration = 320) {
    if (!box || box.isEmpty()) {
      box = new THREE.Box3(
        new THREE.Vector3(-110, -110, 0),
        new THREE.Vector3(110, 110, 60),
      );
    }
    const center = box.getCenter(new THREE.Vector3());
    const radius = Math.max(12, box.getSize(new THREE.Vector3()).length() / 2);
    const dir = direction.clone().normalize();
    const distance = radius * 2.35 + 35;
    const position = center.clone().add(dir.multiplyScalar(distance));
    if (this.orthographic) {
      const halfHeight = radius * 1.35;
      this.camera.top = halfHeight;
      this.camera.bottom = -halfHeight;
      this.camera.left = -halfHeight * ((this.viewWidth || 1) / (this.viewHeight || 1));
      this.camera.right = -this.camera.left;
      this.camera.zoom = 1;
      this.camera.updateProjectionMatrix();
    }
    this.moveCamera(position, center, duration);
  }

  setView(name) {
    if (name === 'ortho') {
      return this.toggleOrthographic();
    }
    if (name === 'fit') {
      const box = this.sceneBounds();
      this.frameBox(box);
      return;
    }
    const directions = {
      iso: new THREE.Vector3(1, -1, 0.82),
      top: new THREE.Vector3(0.002, -0.002, 1),
      front: new THREE.Vector3(0, -1, 0.04),
      back: new THREE.Vector3(0, 1, 0.04),
      right: new THREE.Vector3(1, 0, 0.04),
      left: new THREE.Vector3(-1, 0, 0.04),
      bottom: new THREE.Vector3(0.002, 0.002, -1),
    };
    const direction = directions[name] || directions.iso;
    const box = this.sceneBounds();
    const center = box.isEmpty() ? new THREE.Vector3(0, 0, 12) : box.getCenter(new THREE.Vector3());
    const radius = box.isEmpty()
      ? 150
      : Math.max(20, box.getSize(new THREE.Vector3()).length() / 2);
    const distance = radius * 2.35 + 60;
    this.moveCamera(center.clone().add(direction.clone().normalize().multiplyScalar(distance)), center, 300);
  }

  sceneBounds() {
    const { parent } = collectTree(this.app.project);
    const box = new THREE.Box3();
    for (const node of this.app.project.nodes) {
      if (node.visible === false) continue;
      const nodeBox = new THREE.Box3();
      nodeBBox(node, parent, this.app.assets, nodeBox);
      box.union(nodeBox);
    }
    return box;
  }

  buildViewCube() {
    const host = this.viewCube;
    if (!host || host.dataset.ready === '1') return;
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 100 100');
    svg.setAttribute('aria-hidden', 'false');
    const faces = [
      {
        name: 'top',
        label: 'Сверху',
        title: 'Вид сверху',
        normal: [0, 0, 1],
        corners: [[-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]],
      },
      {
        name: 'bottom',
        label: 'Снизу',
        title: 'Вид снизу',
        normal: [0, 0, -1],
        corners: [[-1, 1, -1], [1, 1, -1], [1, -1, -1], [-1, -1, -1]],
      },
      {
        name: 'front',
        label: 'Спереди',
        title: 'Вид спереди',
        normal: [0, -1, 0],
        corners: [[-1, -1, 1], [1, -1, 1], [1, -1, -1], [-1, -1, -1]],
      },
      {
        name: 'back',
        label: 'Сзади',
        title: 'Вид сзади',
        normal: [0, 1, 0],
        corners: [[1, 1, 1], [-1, 1, 1], [-1, 1, -1], [1, 1, -1]],
      },
      {
        name: 'right',
        label: 'Справа',
        title: 'Вид справа',
        normal: [1, 0, 0],
        corners: [[1, -1, 1], [1, 1, 1], [1, 1, -1], [1, -1, -1]],
      },
      {
        name: 'left',
        label: 'Слева',
        title: 'Вид слева',
        normal: [-1, 0, 0],
        corners: [[-1, 1, 1], [-1, -1, 1], [-1, -1, -1], [-1, 1, -1]],
      },
    ];
    this.viewCubeFaces = faces.map((face) => {
      const group = document.createElementNS(ns, 'g');
      group.classList.add('viewcube-face');
      group.dataset.view = face.name;
      group.dataset.face = face.name;
      group.setAttribute('role', 'button');
      group.setAttribute('tabindex', '0');
      group.setAttribute('aria-label', face.title);
      const title = document.createElementNS(ns, 'title');
      title.textContent = face.title;
      const polygon = document.createElementNS(ns, 'polygon');
      const label = document.createElementNS(ns, 'text');
      label.textContent = face.label;
      group.append(title, polygon, label);
      svg.append(group);
      return { ...face, group, polygon, label };
    });
    host.append(svg);
    host.dataset.ready = '1';
  }

  updateViewCube() {
    if (!this.viewCube || !this.controls) return;
    if (!this.viewCubeFaces) this.buildViewCube();
    if (!this.viewCubeFaces) return;
    const direction = this.camera.position.clone().sub(this.controls.target);
    if (direction.lengthSq() < 1e-8) return;
    direction.normalize();
    // Базис камеры берём из азимута, а не из векторного произведения
    // с мировой вертикалью: иначе у полюсов (вид сверху/снизу) правая ось
    // поворачивается на 45° и куб «прыгает» ромбом.
    const horizontal = Math.hypot(direction.x, direction.y);
    const yaw = horizontal > 0.02 ? Math.atan2(direction.x, -direction.y) : 0;
    const right = new THREE.Vector3(Math.cos(yaw), Math.sin(yaw), 0);
    const forward = direction.clone().negate();
    const up = new THREE.Vector3().crossVectors(right, forward).normalize();
    const scale = 44;
    const center = 50;
    const vertex = new THREE.Vector3();
    const normal = new THREE.Vector3();
    for (const face of this.viewCubeFaces) {
      normal.set(face.normal[0], face.normal[1], face.normal[2]);
      const facing = normal.dot(direction);
      if (facing <= 0.015) {
        face.group.style.display = 'none';
        continue;
      }
      face.group.style.display = '';
      const points = [];
      for (const corner of face.corners) {
        vertex.set(corner[0], corner[1], corner[2]);
        points.push([
          center + vertex.dot(right) * scale,
          center - vertex.dot(up) * scale,
        ]);
      }
      face.polygon.setAttribute(
        'points',
        points.map(([x, y]) => `${x.toFixed(2)},${y.toFixed(2)}`).join(' '),
      );
      const cx = points.reduce((sum, point) => sum + point[0], 0) / points.length;
      const cy = points.reduce((sum, point) => sum + point[1], 0) / points.length;
      face.label.setAttribute('x', cx.toFixed(2));
      face.label.setAttribute('y', cy.toFixed(2));
      face.group.classList.toggle('is-edge', facing < 0.16);
    }
  }

  moveCamera(position, target, duration = 0) {
    if (!duration) {
      this.camera.position.copy(position);
      this.controls.target.copy(target);
      this.controls.update();
      return;
    }
    this.tween = {
      start: performance.now(),
      duration,
      fromPos: this.camera.position.clone(),
      toPos: position.clone(),
      fromTarget: this.controls.target.clone(),
      toTarget: target.clone(),
    };
  }

  animate(now) {
    requestAnimationFrame(this.animate);
    const delta = Math.min(0.1, (now - this.lastFrame) / 1000);
    this.lastFrame = now;

    if (this.tween) {
      const t = Math.min(1, (now - this.tween.start) / this.tween.duration);
      const e = 1 - Math.pow(1 - t, 3);
      this.camera.position.lerpVectors(this.tween.fromPos, this.tween.toPos, e);
      this.controls.target.lerpVectors(this.tween.fromTarget, this.tween.toTarget, e);
      if (t >= 1) this.tween = null;
    }

    this.controls.update();
    this.updateViewCube();
    this.renderer.render(this.scene, this.camera);
    this.updateMeasureLabel();

    this.fpsFrames += 1;
    if (now - this.fpsTime > 600) {
      const fps = Math.round((this.fpsFrames * 1000) / (now - this.fpsTime));
      this.fpsFrames = 0;
      this.fpsTime = now;
      this.app.ui.setFps(fps);
    }
    this.app.onFrame();
  }

  updateStats() {
    let triangles = 0;
    for (const mesh of this.objects.values()) {
      const geometry = mesh.geometry;
      if (!geometry) continue;
      triangles += geometry.index
        ? geometry.index.count / 3
        : geometry.attributes.position.count / 3;
    }
    this.app.ui.setSceneTriangles(triangles);
  }

  screenshotDataURL() {
    this.renderer.render(this.scene, this.camera);
    return this.canvas.toDataURL('image/png');
  }
}
