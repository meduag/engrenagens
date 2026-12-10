// @ts-check
/**
 * Cena 3D: câmera orbital, as duas engrenagens, eixos e simulação de rotação.
 * Eixo Z para cima (eixos das engrenagens). Unidades em mm.
 */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { buildGearGeometry } from './gear-mesh.js';
import { buildBevelGeometry } from './bevel-mesh.js';

export class Viewer {
  /** @param {HTMLElement} el */
  constructor(el) {
    this.el = el;
    this.renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    el.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x0b1220);
    this.camera = new THREE.PerspectiveCamera(40, 1, 0.1, 20000);
    this.camera.up.set(0, 0, 1);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.screenSpacePanning = true;

    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x334155, 1.6));
    const key = new THREE.DirectionalLight(0xffffff, 2.2);
    key.position.set(1, -1.6, 2.2);
    this.scene.add(key);
    const fill = new THREE.DirectionalLight(0xaec6ff, 0.9);
    fill.position.set(-2, 1.5, -1);
    this.scene.add(fill);
    this.key = key;

    this.mat1 = new THREE.MeshStandardMaterial({ color: 0x3b82f6, metalness: 0.35, roughness: 0.42 });
    this.mat2 = new THREE.MeshStandardMaterial({ color: 0xf59e0b, metalness: 0.35, roughness: 0.42 });
    this.edgeMat = new THREE.LineBasicMaterial({ color: 0x0b1220, transparent: true, opacity: 0.45 });
    this.shaftMat = new THREE.LineDashedMaterial({ color: 0x64748b, dashSize: 3, gapSize: 2 });

    this.pivot1 = new THREE.Group();
    this.pivot2 = new THREE.Group();
    this.mount2 = new THREE.Group(); // posição/orientação do eixo da Eng. 2
    this.mount2.add(this.pivot2);
    this.scene.add(this.pivot1, this.mount2);
    this.grid = null;
    this.shafts = new THREE.Group();
    this.scene.add(this.shafts);

    this.design = null;
    this.visible = 'both';
    this.playing = true;
    this.rpm1 = 10;
    this.theta1 = 0;
    this.lastSize = 0;
    this.lastT = performance.now();

    new ResizeObserver(() => this.resize()).observe(el);
    this.resize();
    this.renderer.setAnimationLoop(() => this.tick());
  }

  resize() {
    const w = this.el.clientWidth || 1;
    const h = this.el.clientHeight || 1;
    this.renderer.setSize(w, h, false);
    this.renderer.domElement.style.width = w + 'px';
    this.renderer.domElement.style.height = h + 'px';
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  /** Atualiza as peças. design = resultado de computeDesign com ok = true; null esconde tudo. */
  setDesign(design) {
    this.design = design;
    for (const p of [this.pivot1, this.pivot2]) {
      for (const c of [...p.children]) {
        p.remove(c);
        /** @type {any} */ (c).geometry?.dispose();
      }
    }
    for (const c of [...this.shafts.children]) { this.shafts.remove(c); /** @type {any} */ (c).geometry?.dispose(); }
    if (!design) return;

    const bevel = design.pair.type === 'bevel';
    const add = (pivot, g, mat) => {
      const geom = bevel ? buildBevelGeometry(g) : buildGearGeometry(g);
      const mesh = new THREE.Mesh(geom, mat);
      const edges = new THREE.LineSegments(new THREE.EdgesGeometry(geom, 35), this.edgeMat);
      pivot.add(mesh, edges);
    };
    add(this.pivot1, design.g1, this.mat1);
    add(this.pivot2, design.g2, this.mat2);
    if (bevel) {
      this.mount2.position.set(0, 0, 0);
      this.mount2.rotation.set(0, Math.PI / 2, 0); // eixo da Eng. 2: Z local → +X
    } else {
      this.mount2.position.set(design.pair.a, 0, 0);
      this.mount2.rotation.set(0, 0, 0);
    }

    // eixos (linhas tracejadas)
    const shaft = (p0, p1) => {
      const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints([p0, p1]), this.shaftMat);
      line.computeLineDistances();
      this.shafts.add(line);
    };
    if (bevel) {
      const e1 = design.g1.zBack + design.g1.hubLength + 0.3 * design.pair.Re;
      const e2 = design.g2.zBack + design.g2.hubLength + 0.3 * design.pair.Re;
      shaft(new THREE.Vector3(0, 0, -0.15 * design.pair.Re), new THREE.Vector3(0, 0, e1));
      shaft(new THREE.Vector3(-0.15 * design.pair.Re, 0, 0), new THREE.Vector3(e2, 0, 0));
    } else {
      const half = Math.max(design.g1.b, design.g2.b) / 2;
      const L = half + Math.max(design.g1.ra, design.g2.ra) * 0.6;
      for (const x of [0, design.pair.a]) shaft(new THREE.Vector3(x, 0, -L), new THREE.Vector3(x, 0, L));
    }

    // grade no plano abaixo das peças
    this.scene.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(this.pivot1).union(new THREE.Box3().setFromObject(this.pivot2));
    const sizeV = box.getSize(new THREE.Vector3());
    const size = Math.max(sizeV.x, sizeV.y, sizeV.z);
    if (this.grid) { this.scene.remove(this.grid); this.grid.geometry.dispose(); }
    const step = niceStep(size / 12);
    const n = Math.ceil((size * 2) / step);
    this.grid = new THREE.GridHelper(n * step, n, 0x334155, 0x1e293b);
    this.grid.rotation.x = Math.PI / 2;
    const c = box.getCenter(new THREE.Vector3());
    this.grid.position.set(c.x, c.y, box.min.z - 0.03 * size);
    this.scene.add(this.grid);

    const typeChanged = this.lastType !== design.pair.type;
    this.lastType = design.pair.type;
    this.applyVisibility();
    this.applyAngles();
    // reenquadra automaticamente na primeira vez ou se o tamanho mudou muito
    if (typeChanged || !this.lastSize || size / this.lastSize > 1.6 || size / this.lastSize < 0.6) this.fit();
    this.lastSize = size;
  }

  setVisibility(mode) {
    this.visible = mode;
    this.applyVisibility();
  }

  applyVisibility() {
    this.pivot1.visible = this.visible !== 'g2';
    this.pivot2.visible = this.visible !== 'g1';
    this.shafts.children.forEach((s, i) => { s.visible = i === 0 ? this.pivot1.visible : this.pivot2.visible; });
  }

  /** Ângulos: Eng. 1 = θ1; Eng. 2 = R2 − θ1·z1/z2 (sentido oposto, relação de transmissão exata). */
  applyAngles() {
    if (!this.design) return;
    const { pair } = this.design;
    this.pivot1.rotation.z = this.theta1;
    this.pivot2.rotation.z = pair.R2 - this.theta1 * pair.ratio;
  }

  resetSimulation() {
    this.theta1 = 0;
    this.applyAngles();
  }

  fit() {
    if (!this.design) return;
    this.scene.updateMatrixWorld(true);
    const box = new THREE.Box3();
    if (this.visible !== 'g2') box.union(new THREE.Box3().setFromObject(this.pivot1));
    if (this.visible !== 'g1') box.union(new THREE.Box3().setFromObject(this.pivot2));
    if (box.isEmpty()) return;
    const center = box.getCenter(new THREE.Vector3());
    const radius = box.getSize(new THREE.Vector3()).length() / 2;
    const dist = (radius / Math.sin((this.camera.fov * Math.PI) / 360)) * 0.95;
    const dir = this.design.pair.type === 'bevel'
      ? new THREE.Vector3(1.0, -1.25, 0.8).normalize()
      : new THREE.Vector3(0.35, -1.0, 0.95).normalize();
    this.camera.position.copy(center).addScaledVector(dir, dist);
    this.camera.near = dist / 100;
    this.camera.far = dist * 100;
    this.camera.updateProjectionMatrix();
    this.controls.target.copy(center);
    this.controls.update();
  }

  tick() {
    const now = performance.now();
    const dt = Math.min(0.1, (now - this.lastT) / 1000);
    this.lastT = now;
    if (this.playing && this.design) {
      this.theta1 += ((this.rpm1 * 2 * Math.PI) / 60) * dt;
      // mantém θ1 limitado sem perder a fase (período comum das duas engrenagens = 2π·z2/mdc)
      if (Math.abs(this.theta1) > 1e6) this.theta1 = 0;
      this.applyAngles();
    }
    this.key.position.copy(this.camera.position).add(new THREE.Vector3(0, 0, this.camera.position.length() * 0.3));
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
  }
}

function niceStep(x) {
  const p = Math.pow(10, Math.floor(Math.log10(x)));
  const m = x / p;
  return (m < 1.5 ? 1 : m < 3.5 ? 2 : m < 7.5 ? 5 : 10) * p;
}
