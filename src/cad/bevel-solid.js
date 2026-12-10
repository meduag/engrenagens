// @ts-check
/**
 * Sólido B-rep (OCCT) de uma engrenagem cônica reta de evolvente esférica.
 *
 * Construção (por setor de um dente, depois copiado — rápido e exato):
 *  1. O contorno (σ, A) de UM setor (−π/z … +π/z: meio vão, dente, meio vão, fechado no eixo)
 *     é projetado a partir do ápice num plano Z = z_ext. A projeção é central, então as curvas
 *     definem exatamente os mesmos cones pelo ápice: arcos → arcos, trechos meridianos → retas,
 *     evolventes esféricas → B-spline (desvio < 0,1 µm).
 *  2. Uma cópia escalada (exata) dá a seção interna; o loft REGRADO entre as duas gera faces
 *     cujas geratrizes passam pelo ápice (flancos cônicos exatos).
 *  3. O setor é intersectado com o corpo de revolução (cone traseiro, cone frontal, planos
 *     traseiro e frontal).
 *  4. As faces do setor (menos os dois cortes meridianos internos) são giradas z vezes e
 *     costuradas num único sólido (o cubo opcional já faz parte do corpo de revolução). Depois: furo.
 */
import { bevelToothSegments, sampleBevelSegment, dirOf } from '../math/bevel.js';
import { loadReplicad } from './occt.js';

const BSPLINE_TOL = 1e-6;

/** Contorno fechado de um setor (dente 0), projetado no plano Z = zp. */
function sectorWire(R, g, zp) {
  const segs = bevelToothSegments(g).filter((s) => s.tag !== 'root');
  const half = Math.PI / g.z;
  const P = (sigma, A) => { const w = dirOf(sigma, A); return [(zp * w[0]) / w[2], (zp * w[1]) / w[2], zp]; };
  const C = [0, 0, zp];
  const edges = [];
  const r0 = P(g.deltaF, -half);
  edges.push(R.makeLine(C, r0));
  let prev = r0;
  const gap = half - g.rootHalf > 1e-9;
  if (gap) {
    const p1 = P(g.deltaF, -g.rootHalf);
    edges.push(R.makeThreePointArc(prev, P(g.deltaF, (-half - g.rootHalf) / 2), p1));
    prev = p1;
  }
  for (const s of segs) {
    const pts = sampleBevelSegment(g, s, { invPoints: 60, arcStep: 100 }).map(([sg, A]) => P(sg, A));
    const p1 = pts[pts.length - 1];
    if (s.type === 'mer') edges.push(R.makeLine(prev, p1));
    else if (s.type === 'circ') edges.push(R.makeThreePointArc(prev, P(s.sigma, (s.A0 + s.A1) / 2), p1));
    else {
      pts[0] = prev;
      edges.push(R.makeBSplineApproximation(pts, { tolerance: BSPLINE_TOL, degMin: 3, degMax: 8 }));
    }
    prev = p1;
  }
  if (gap) {
    const p1 = P(g.deltaF, half);
    edges.push(R.makeThreePointArc(prev, P(g.deltaF, (half + g.rootHalf) / 2), p1));
    prev = p1;
  }
  edges.push(R.makeLine(prev, C));
  return R.assembleWire(edges);
}

/** @returns {Promise<any>} Shape3D no referencial da engrenagem (ápice na origem, eixo +Z) */
export async function buildBevelSolid(g) {
  const R = await loadReplicad();
  const zs = [g.Ptr[1], g.Ptt[1], g.Pht[1], g.Phr[1]];
  const zIn = 0.85 * Math.min(...zs);
  const hub = g.hubLength > 0;
  const zEnd = g.zBack + (hub ? g.hubLength : 0);
  const zOut = 1.15 * Math.max(...zs, zEnd);
  const wOut = sectorWire(R, g, zOut);
  const wIn = wOut.clone().scale(zIn / zOut, [0, 0, 0]);
  const sector = R.loft([wIn, wOut], { ruled: true });

  // corpo de revolução (meridiano r, z), incluindo o cubo; o topo é alargado um pouco para o
  // cone de topo vir do loft
  const sTip = Math.min(g.deltaA + 0.5 * (Math.PI / 180), 89.5 * (Math.PI / 180));
  const at = (Rd, sigma) => { const t = Rd / Math.cos(sigma - g.delta); return [t * Math.sin(sigma), t * Math.cos(sigma)]; };
  let pen = R.draw([0, g.zFront])
    .lineTo(g.Ptr)
    .lineTo(at(g.Ri, sTip))
    .lineTo(at(g.Re, sTip))
    .lineTo(g.Phr);
  if (hub) pen = pen.lineTo([g.hubDiameter / 2, g.zBack]).lineTo([g.hubDiameter / 2, zEnd]);
  const blank = pen
    .lineTo([0, zEnd])
    .close()
    .sketchOnPlane('XZ')
    .revolve([0, 0, 1], { origin: [0, 0, 0] });
  const piece = sector.intersect(blank, { simplify: false });

  // descarta os dois cortes meridianos (±π/z) e costura z cópias giradas
  const half = Math.PI / g.z;
  const onCut = (f) => {
    const c = f.center;
    const nn = f.normalAt();
    return [-half, half].some((A) => {
      const n = [-Math.sin(A), Math.cos(A)];
      return Math.abs(c.x * n[0] + c.y * n[1]) < 1e-6 && Math.abs(nn.x * n[0] + nn.y * n[1]) > 0.999999;
    });
  };
  const keep = piece.faces.filter((f) => !onCut(f));
  const faces = [];
  for (let k = 0; k < g.z; k++) for (const f of keep) faces.push(f.clone().rotate((k * 360) / g.z, [0, 0, 0], [0, 0, 1]));
  let solid = R.makeSolid(faces);
  // junta faces do mesmo domínio (planos, cones, cubo divididos por setor): topologia limpa
  // para as operações booleanas seguintes e STEP menor
  const oc = R.getOC();
  const unify = new oc.ShapeUpgrade_UnifySameDomain(solid.wrapped, true, true, false);
  unify.Build();
  const unified = R.cast(unify.Shape());
  unify.delete();
  solid.delete();
  solid = unified;

  if (g.bore > 0) {
    const z0 = g.zMin - 1;
    const z1 = zEnd + 1;
    solid = solid.cut(R.makeCylinder(g.bore / 2, z1 - z0, [0, 0, z0], [0, 0, 1]));
  }
  return solid;
}

/** Posiciona a Eng. 2 cônica no conjunto: fase R2 no próprio eixo, depois eixo Z → X. */
export function placeBevelGear2(solid, pair, extraAngleRad = 0) {
  return solid
    .rotate(((pair.R2 + extraAngleRad) * 180) / Math.PI, [0, 0, 0], [0, 0, 1])
    .rotate(90, [0, 0, 0], [0, 1, 0]);
}
