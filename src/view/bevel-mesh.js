// @ts-check
/**
 * Malha Three.js de uma engrenagem cônica reta (evolvente esférica), a partir do mesmo contorno
 * (σ, A) usado no sólido OCCT (src/math/bevel.js).
 *
 * Os flancos são faixas regradas do cone frontal (Ri) ao traseiro (Re) ao longo de raios que
 * passam pelo ápice — exatamente como na peça real. Tampas: cone traseiro + plano traseiro,
 * cone frontal + plano frontal; furo e cubo opcionais. Referencial: ápice na origem, eixo +Z.
 */
import * as THREE from 'three';
import { bevelOutline, dirOf } from '../math/bevel.js';

const SHARP_COS = Math.cos((25 * Math.PI) / 180);

export function buildBevelGeometry(g) {
  const out = bevelOutline(g, { invPoints: 10, arcStep: (4 * Math.PI) / 180 });
  const N = out.length;
  const pos = [];
  const idx = [];
  const push = (x, y, z) => { pos.push(x, y, z); return pos.length / 3 - 1; };

  const dirs = out.map(([s, A]) => dirOf(s, A));
  const kOf = (s) => 1 / Math.cos(s - g.delta);
  const toe = out.map(([s], i) => dirs[i].map((c) => c * g.Ri * kOf(s)));
  const heel = out.map(([s], i) => dirs[i].map((c) => c * g.Re * kOf(s)));

  // quinas (duplica vértices para manter arestas vivas)
  const sharp = new Uint8Array(N);
  for (let i = 0; i < N; i++) {
    const p = heel[(i - 1 + N) % N], c = heel[i], n = heel[(i + 1) % N];
    const a = [c[0] - p[0], c[1] - p[1], c[2] - p[2]];
    const b = [n[0] - c[0], n[1] - c[1], n[2] - c[2]];
    const cos = (a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) / (Math.hypot(...a) * Math.hypot(...b) || 1);
    sharp[i] = cos < SHARP_COS ? 1 : 0;
  }

  // ---- flancos / pé / topo: faixa toe → heel
  const ring = (pts) => {
    const rin = new Uint32Array(N), rout = new Uint32Array(N);
    for (let i = 0; i < N; i++) {
      rin[i] = push(...pts[i]);
      rout[i] = sharp[i] ? push(...pts[i]) : rin[i];
    }
    return [rin, rout];
  };
  const [tIn, tOut] = ring(toe);
  const [hIn, hOut] = ring(heel);
  for (let i = 0; i < N; i++) {
    const i1 = (i + 1) % N;
    // contorno CCW visto de +Z; "subir" = do toe para o heel (afastando do ápice) → normal para fora
    idx.push(tOut[i], tIn[i1], hIn[i1], tOut[i], hIn[i1], hOut[i]);
  }

  // ---- tampas
  const nb = 96;
  const circle = (r) => Array.from({ length: nb }, (_, i) => new THREE.Vector2(r * Math.cos((2 * Math.PI * i) / nb), r * Math.sin((2 * Math.PI * i) / nb)));
  const addCap = (verts3, contour2, holes2, holeZ, up) => {
    const tris = THREE.ShapeUtils.triangulateShape(contour2, holes2);
    const base = pos.length / 3;
    for (const v of verts3) push(...v);
    holes2.forEach((h, k) => { for (const v of h) push(v.x, v.y, holeZ[k]); });
    const all2 = contour2.concat(...holes2);
    for (const [a, b, c] of tris) {
      const p0 = all2[a], p1 = all2[b], p2 = all2[c];
      const ccw = (p1.x - p0.x) * (p2.y - p0.y) - (p2.x - p0.x) * (p1.y - p0.y) > 0;
      if (ccw === up) idx.push(base + a, base + b, base + c);
      else idx.push(base + a, base + c, base + b);
    }
  };
  const flatAnnulus = (rOut, rIn, z, up) => {
    const c = circle(rOut);
    const verts = c.map((v) => [v.x, v.y, z]);
    addCap(verts, c, rIn > 0 ? [circle(rIn)] : [], [z], up);
  };
  const rBore = g.bore / 2;
  const hub = g.hubLength > 0;
  const rHub = g.hubDiameter / 2;
  // traseira: contorno no cone traseiro + anel logo abaixo do pé, depois plano até cubo/furo
  const rrB = g.Phr[0] * 0.995;
  addCap(heel, heel.map((p) => new THREE.Vector2(p[0], p[1])), [circle(rrB)], [g.zBack], true);
  flatAnnulus(rrB, hub ? rHub : rBore, g.zBack, true);
  // frontal
  const rrF = g.Ptr[0] * 0.995;
  addCap(toe, toe.map((p) => new THREE.Vector2(p[0], p[1])), [circle(rrF)], [g.zFront], false);
  flatAnnulus(rrF, rBore, g.zFront, false);

  // ---- cilindros (normais: cubo para fora, furo para dentro)
  const cylinder = (r, z0, z1, outward) => {
    const base = pos.length / 3;
    for (let i = 0; i < nb; i++) {
      const a = (2 * Math.PI * i) / nb;
      push(r * Math.cos(a), r * Math.sin(a), z0);
      push(r * Math.cos(a), r * Math.sin(a), z1);
    }
    for (let i = 0; i < nb; i++) {
      const i1 = (i + 1) % nb;
      const A = base + 2 * i, D = base + 2 * i + 1, B = base + 2 * i1, C = base + 2 * i1 + 1;
      if (outward) idx.push(A, B, C, A, C, D);
      else idx.push(A, C, B, A, D, C);
    }
  };
  const zEnd = g.zBack + (hub ? g.hubLength : 0);
  if (hub) {
    cylinder(rHub, g.zBack, zEnd, true);
    flatAnnulus(rHub, rBore, zEnd, true);
  }
  if (rBore > 0) cylinder(rBore, g.zFront, zEnd, false);

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geom.setIndex(idx);
  geom.computeVertexNormals();
  geom.computeBoundingSphere();
  return geom;
}
