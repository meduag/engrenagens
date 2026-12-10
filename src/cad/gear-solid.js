// @ts-check
/**
 * Geração dos sólidos B-rep (OCCT, via replicad) e exportação STEP.
 *
 * O contorno vem de src/math/profile.js (mesma fonte da visualização):
 *   - arcos de pé, topo e arredondamento → arcos exatos (3 pontos)
 *   - trechos radiais → retas
 *   - flancos evolventes → uma B-spline por flanco (aproximação OCCT, desvio < 0,1 µm)
 * O sólido helicoidal é uma varredura com hélice auxiliar (BRepOffsetAPI_MakePipeShell),
 * que gera flancos helicoidais reais. O furo é um cilindro subtraído (face cilíndrica exata).
 *
 * Referencial: eixo da engrenagem = Z, plano médio em Z = 0, dente nº 0 centrado no eixo +X
 * no plano médio. A Eng. 2 do conjunto fica em X = a, girada pela fase R2.
 */
import { toothSegments, segmentStart, segmentEnd, sampleSegment, rot } from '../math/profile.js';
import { loadReplicad } from './occt.js';
import { buildBevelSolid, placeBevelGear2 } from './bevel-solid.js';

const BSPLINE_TOL = 1e-6; // mm (desvio real medido < 0,1 µm)
const RAD2DEG = 180 / Math.PI;

/** Constrói o contorno fechado (Wire OCCT) da seção transversal no plano Z = z0. */
export function buildProfileWire(R, g, z0) {
  const segs = toothSegments(g);
  const pitchA = (2 * Math.PI) / g.z;
  const P = (p) => [p[0], p[1], z0];
  const edges = [];
  let first = null;
  let prev = null;
  for (let k = 0; k < g.z; k++) {
    const a = k * pitchA;
    for (let i = 0; i < segs.length; i++) {
      const s = segs[i];
      const p0 = prev ?? rot(segmentStart(g, s), a);
      if (!first) first = p0;
      const isLast = k === g.z - 1 && i === segs.length - 1;
      const p1 = isLast ? first : rot(segmentEnd(g, s), a);
      if (s.type === 'line') {
        edges.push(R.makeLine(P(p0), P(p1)));
      } else if (s.type === 'arc') {
        const am = (s.a0 + s.a1) / 2;
        const pm = rot([s.c[0] + s.r * Math.cos(am), s.c[1] + s.r * Math.sin(am)], a);
        edges.push(R.makeThreePointArc(P(p0), P(pm), P(p1)));
      } else {
        const pts = sampleSegment(g, s, { invPoints: 60 }).map((p) => rot(p, a));
        pts[0] = p0;
        pts[pts.length - 1] = p1;
        edges.push(R.makeBSplineApproximation(pts.map(P), { tolerance: BSPLINE_TOL, degMin: 3, degMax: 8 }));
      }
      prev = p1;
    }
  }
  return R.assembleWire(edges);
}

/**
 * Sólido de uma engrenagem (no seu próprio referencial).
 * @returns {Promise<any>} Shape3D do replicad
 */
export async function buildGearSolid(g) {
  const R = await loadReplicad();
  const b = g.b;
  const wire = buildProfileWire(R, g, -b / 2);
  const sketch = new R.Sketch(wire, { defaultOrigin: [0, 0, -b / 2], defaultDirection: [0, 0, 1] });
  const twistDeg = g.twistRad * RAD2DEG;
  let solid = Math.abs(twistDeg) > 1e-9 ? sketch.extrude(b, { twistAngle: twistDeg }) : sketch.extrude(b);
  // a varredura parte da seção inferior; girar −φ/2 deixa o plano médio (Z = 0) na fase de referência
  if (Math.abs(twistDeg) > 1e-9) solid = solid.rotate(-twistDeg / 2, [0, 0, 0], [0, 0, 1]);
  if (g.bore > 0) {
    const cyl = R.makeCylinder(g.bore / 2, b + 2, [0, 0, -b / 2 - 1], [0, 0, 1]);
    solid = solid.cut(cyl);
  }
  return solid;
}

/** Posiciona a Eng. 2 no conjunto (fase R2 + rotação extra, translação a). */
export function placeGear2(solid, pair, extraAngleRad = 0) {
  return solid.rotate((pair.R2 + extraAngleRad) * RAD2DEG, [0, 0, 0], [0, 0, 1]).translate(pair.a, 0, 0);
}

export const COLORS = { g1: '#3b82f6', g2: '#f59e0b' };

export function partName(g) {
  const base = g.key === 'g1' ? 'Engrenagem_1_principal' : 'Engrenagem_2_secundaria';
  if (g.type === 'bevel') return `${base}_conica_z${g.z}_m${g.m}`;
  return `${base}_z${g.z}_mn${g.mn}_${g.hand === 'R' ? 'direita' : 'esquerda'}`;
}

/** Sólido de qualquer tipo de engrenagem (helicoidal ou cônica). */
export const buildAnySolid = (g) => (g.type === 'bevel' ? buildBevelSolid(g) : buildGearSolid(g));
/** Posiciona a Eng. 2 no conjunto conforme o tipo de par. */
export const placeAnyGear2 = (solid, pair, extra = 0) => (pair.type === 'bevel' ? placeBevelGear2(solid, pair, extra) : placeGear2(solid, pair, extra));

/**
 * Gera o texto STEP (AP214, mm).
 * @param {{ g1: any, g2: any, pair: any }} design  resultado de computeDesign (ok = true)
 * @param {'g1'|'g2'|'pair'} which
 */
export async function exportStepText(design, which) {
  const R = await loadReplicad();
  const parts = [];
  if (which === 'g1' || which === 'pair') {
    parts.push({ shape: await buildAnySolid(design.g1), name: partName(design.g1), color: COLORS.g1 });
  }
  if (which === 'g2' || which === 'pair') {
    let s = await buildAnySolid(design.g2);
    if (which === 'pair') s = placeAnyGear2(s, design.pair);
    parts.push({ shape: s, name: partName(design.g2), color: COLORS.g2 });
  }
  const blob = R.exportSTEP(parts, { unit: 'MM', modelUnit: 'MM' });
  const text = await blob.text();
  const volumes = parts.map((p) => R.measureVolume(p.shape));
  for (const p of parts) p.shape.delete?.();
  return { text, volumes };
}
