// @ts-check
/**
 * Malha Three.js de uma engrenagem helicoidal, gerada a partir do MESMO perfil transversal
 * usado no sólido OCCT (src/math/profile.js). A seção é girada linearmente ao longo de Z
 * (torção φ·z/b), o que é exatamente a definição de um dente helicoidal.
 *
 * Referencial: eixo Z, plano médio em Z = 0, dente 0 centrado em +X no plano médio.
 */
import * as THREE from 'three';
import { profilePolyline } from '../math/profile.js';

const SHARP_COS = Math.cos((25 * Math.PI) / 180);

/** @returns {THREE.BufferGeometry} */
export function buildGearGeometry(g) {
  const pts = profilePolyline(g, { invPoints: 10, arcStep: (4 * Math.PI) / 180 });
  const N = pts.length;
  const b = g.b;
  const phi = g.twistRad;
  const S = Math.abs(phi) > 1e-9 ? Math.max(2, Math.ceil(Math.abs(phi) / ((1.5 * Math.PI) / 180))) : 1;

  // vértices "quinas" são duplicados para manter arestas vivas (topo/flanco) na iluminação
  const sharp = new Uint8Array(N);
  for (let i = 0; i < N; i++) {
    const p = pts[(i - 1 + N) % N], c = pts[i], n = pts[(i + 1) % N];
    const ax = c[0] - p[0], ay = c[1] - p[1], bx = n[0] - c[0], by = n[1] - c[1];
    const cos = (ax * bx + ay * by) / (Math.hypot(ax, ay) * Math.hypot(bx, by) || 1);
    sharp[i] = cos < SHARP_COS ? 1 : 0;
  }

  const pos = [];
  const idx = [];
  const push = (x, y, z) => { pos.push(x, y, z); return pos.length / 3 - 1; };

  // ---- paredes laterais (dentes)
  const ringsIn = [];
  const ringsOut = [];
  for (let j = 0; j <= S; j++) {
    const z = -b / 2 + (b * j) / S;
    const a = (phi * z) / b;
    const c = Math.cos(a), s = Math.sin(a);
    const rin = new Uint32Array(N);
    const rout = new Uint32Array(N);
    for (let i = 0; i < N; i++) {
      const [x, y] = pts[i];
      const X = c * x - s * y, Y = s * x + c * y;
      rin[i] = push(X, Y, z);
      rout[i] = sharp[i] ? push(X, Y, z) : rin[i];
    }
    ringsIn.push(rin);
    ringsOut.push(rout);
  }
  for (let j = 0; j < S; j++) {
    for (let i = 0; i < N; i++) {
      const i1 = (i + 1) % N;
      const A = ringsOut[j][i], B = ringsIn[j][i1], C = ringsIn[j + 1][i1], D = ringsOut[j + 1][i];
      idx.push(A, B, C, A, C, D);
    }
  }

  // ---- tampas (coroa com furo)
  const nb = 64;
  const rb = g.bore / 2;
  const contour = pts.map(([x, y]) => new THREE.Vector2(x, y));
  const hole = [];
  if (rb > 0) for (let i = 0; i < nb; i++) hole.push(new THREE.Vector2(rb * Math.cos((2 * Math.PI * i) / nb), rb * Math.sin((2 * Math.PI * i) / nb)));
  const tris = THREE.ShapeUtils.triangulateShape(contour, rb > 0 ? [hole] : []);
  const all = rb > 0 ? contour.concat(hole) : contour;
  for (const [z, up] of [[b / 2, true], [-b / 2, false]]) {
    const a = (phi * z) / b;
    const c = Math.cos(a), s = Math.sin(a);
    const base = pos.length / 3;
    for (const v of all) push(c * v.x - s * v.y, s * v.x + c * v.y, z);
    for (const [i0, i1, i2] of tris) {
      const p0 = all[i0], p1 = all[i1], p2 = all[i2];
      const ccw = (p1.x - p0.x) * (p2.y - p0.y) - (p2.x - p0.x) * (p1.y - p0.y) > 0;
      if (ccw === up) idx.push(base + i0, base + i1, base + i2);
      else idx.push(base + i0, base + i2, base + i1);
    }
  }

  // ---- parede do furo (normais para dentro)
  if (rb > 0) {
    const base = pos.length / 3;
    for (let i = 0; i < nb; i++) {
      const a = (2 * Math.PI * i) / nb;
      push(rb * Math.cos(a), rb * Math.sin(a), -b / 2);
      push(rb * Math.cos(a), rb * Math.sin(a), b / 2);
    }
    for (let i = 0; i < nb; i++) {
      const i1 = (i + 1) % nb;
      const A = base + 2 * i, D = base + 2 * i + 1, B = base + 2 * i1, C = base + 2 * i1 + 1;
      idx.push(A, C, B, A, D, C);
    }
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geom.setIndex(idx);
  geom.computeVertexNormals();
  geom.computeBoundingSphere();
  return geom;
}
