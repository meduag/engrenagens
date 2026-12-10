// @ts-check
/**
 * Perfil transversal (seção no plano XY) de uma engrenagem: lista exata de segmentos
 * (arcos, retas, evolventes) e funções de amostragem.
 *
 * Esta é a ÚNICA fonte da forma do dente. Ela alimenta:
 *   - a malha Three.js da visualização (pontos amostrados),
 *   - o sólido OCCT da exportação STEP (arcos exatos + evolventes em Bézier cúbicas),
 *   - a verificação numérica de interferência (função halfAngleAt).
 *
 * Um dente é centrado em θ = 0. Percurso anti-horário (CCW), começando no círculo de pé:
 *   arco de pé → arredondamento → reta radial → evolvente (lado −) → arco de topo →
 *   evolvente (lado +) → reta radial → arredondamento   (repetido z vezes, girando 2π/z)
 */

/** Ponto de um flanco evolvente. side = −1 (flanco em ângulo negativo) ou +1. t = ângulo de rolamento. */
export function involutePoint(g, side, t) {
  const r = g.rb * Math.sqrt(1 + t * t);
  const phi = side * (g.psiB - (t - Math.atan(t)));
  return [r * Math.cos(phi), r * Math.sin(phi)];
}

/** Derivada do ponto evolvente em relação a u = t² (finita em t = 0, ao contrário de d/dt). */
function involuteDu(g, side, t) {
  const phi = side * (g.psiB - (t - Math.atan(t)));
  const k = g.rb / (2 * Math.sqrt(1 + t * t));
  const c = Math.cos(phi);
  const s = Math.sin(phi);
  // dP/du = k·[(cosφ, sinφ) − side·t·(−sinφ, cosφ)]
  return [k * (c + side * t * s), k * (s - side * t * c)];
}

const tAt = (g, r) => Math.sqrt(Math.max(0, (r * r) / (g.rb * g.rb) - 1));
const polar = (r, a) => [r * Math.cos(a), r * Math.sin(a)];

/**
 * Segmentos de UM dente (dente 0), em ordem CCW. Cada segmento:
 *  { type: 'arc', c:[x,y], r, a0, a1 }   arco de circunferência de a0 a a1 (ângulos em torno de c)
 *  { type: 'line', p0, p1 }
 *  { type: 'inv', side, t0, t1 }          evolvente de t0 a t1
 * O último ponto do dente coincide com o primeiro ponto do dente seguinte.
 */
export function toothSegments(g) {
  const segs = [];
  const pitchA = (2 * Math.PI) / g.z;
  const rootEnd = g.rootHalfAngle; // ângulo onde o flanco encontra o pé
  // arco de pé: do flanco + do dente anterior (−pitch + rootEnd) até o flanco − deste dente (−rootEnd)
  if (pitchA - 2 * rootEnd > 1e-9) {
    segs.push({ type: 'arc', c: [0, 0], r: g.rf, a0: -pitchA + rootEnd, a1: -rootEnd, tag: 'root' });
  }
  const tS = tAt(g, g.rStart);
  const tA = tAt(g, g.ra);
  const below = g.rf < g.rb; // existe trecho abaixo da base

  // lado − (subindo)
  if (below) {
    if (g.rho > 0) {
      const C = polar(g.rc, -g.thetaC);
      const pRoot = polar(g.rf, -g.thetaC);
      const pLine = polar(g.rt, -g.psiB);
      const a0 = Math.atan2(pRoot[1] - C[1], pRoot[0] - C[0]);
      let a1 = Math.atan2(pLine[1] - C[1], pLine[0] - C[0]);
      a1 = a0 + wrapPi(a1 - a0);
      segs.push({ type: 'arc', c: C, r: g.rho, a0, a1, tag: 'fillet' });
    }
    if (g.rb - g.rt > 1e-9) segs.push({ type: 'line', p0: polar(g.rt, -g.psiB), p1: polar(g.rb, -g.psiB), tag: 'radial' });
  }
  segs.push({ type: 'inv', side: -1, t0: tS, t1: tA, tag: 'flank' });
  // topo
  segs.push({ type: 'arc', c: [0, 0], r: g.ra, a0: -g.psiA, a1: g.psiA, tag: 'tip' });
  // lado + (descendo)
  segs.push({ type: 'inv', side: 1, t0: tA, t1: tS, tag: 'flank' });
  if (below) {
    if (g.rb - g.rt > 1e-9) segs.push({ type: 'line', p0: polar(g.rb, g.psiB), p1: polar(g.rt, g.psiB), tag: 'radial' });
    if (g.rho > 0) {
      const C = polar(g.rc, g.thetaC);
      const pLine = polar(g.rt, g.psiB);
      const pRoot = polar(g.rf, g.thetaC);
      const a0 = Math.atan2(pLine[1] - C[1], pLine[0] - C[0]);
      let a1 = Math.atan2(pRoot[1] - C[1], pRoot[0] - C[0]);
      a1 = a0 + wrapPi(a1 - a0);
      segs.push({ type: 'arc', c: C, r: g.rho, a0, a1, tag: 'fillet' });
    }
  }
  return segs;
}

export function wrapPi(a) {
  return a - 2 * Math.PI * Math.round(a / (2 * Math.PI));
}

export function segmentStart(g, s) {
  if (s.type === 'arc') return [s.c[0] + s.r * Math.cos(s.a0), s.c[1] + s.r * Math.sin(s.a0)];
  if (s.type === 'line') return s.p0;
  return involutePoint(g, s.side, s.t0);
}
export function segmentEnd(g, s) {
  if (s.type === 'arc') return [s.c[0] + s.r * Math.cos(s.a1), s.c[1] + s.r * Math.sin(s.a1)];
  if (s.type === 'line') return s.p1;
  return involutePoint(g, s.side, s.t1);
}

/** Amostra um segmento com pontos (inclui início e fim). */
export function sampleSegment(g, s, opts = {}) {
  const pts = [];
  if (s.type === 'line') return [s.p0, s.p1];
  if (s.type === 'arc') {
    const maxStep = opts.arcStep ?? (3 * Math.PI) / 180;
    const n = Math.max(1, Math.ceil(Math.abs(s.a1 - s.a0) / maxStep));
    for (let i = 0; i <= n; i++) {
      const a = s.a0 + ((s.a1 - s.a0) * i) / n;
      pts.push([s.c[0] + s.r * Math.cos(a), s.c[1] + s.r * Math.sin(a)]);
    }
    return pts;
  }
  // evolvente: amostra uniforme em u = t² (mais pontos perto da base, onde a curvatura é maior)
  const n = opts.invPoints ?? 14;
  const u0 = s.t0 * s.t0;
  const u1 = s.t1 * s.t1;
  for (let i = 0; i <= n; i++) {
    const t = Math.sqrt(u0 + ((u1 - u0) * i) / n);
    pts.push(involutePoint(g, s.side, t));
  }
  return pts;
}

/** Gira um ponto 2D. */
export function rot([x, y], a) {
  const c = Math.cos(a);
  const s = Math.sin(a);
  return [c * x - s * y, s * x + c * y];
}

/**
 * Contorno fechado completo como polilinha (sem repetir o primeiro ponto no final).
 * @returns {number[][]}
 */
export function profilePolyline(g, opts = {}) {
  const segs = toothSegments(g);
  const tooth = [];
  for (const s of segs) {
    const p = sampleSegment(g, s, opts);
    for (let i = 0; i < p.length - 1; i++) tooth.push(p[i]); // fim do segmento = início do próximo
  }
  const out = [];
  const pitchA = (2 * Math.PI) / g.z;
  for (let k = 0; k < g.z; k++) for (const p of tooth) out.push(rot(p, k * pitchA));
  return out;
}

/** Área de polígono (fórmula do laço). Positiva para contorno CCW. */
export function polygonArea(pts) {
  let A = 0;
  for (let i = 0, n = pts.length; i < n; i++) {
    const [x0, y0] = pts[i];
    const [x1, y1] = pts[(i + 1) % n];
    A += x0 * y1 - x1 * y0;
  }
  return A / 2;
}

/**
 * Área exata da seção transversal (sem o furo), por integração de Green sobre os segmentos.
 * Usada para conferir o volume do sólido OCCT: V = área × b (a torção não altera o volume).
 */
export function sectionArea(g) {
  let A = 0;
  for (const s of toothSegments(g)) {
    if (s.type === 'line') {
      A += (s.p0[0] * s.p1[1] - s.p1[0] * s.p0[1]) / 2;
    } else if (s.type === 'arc') {
      const [cx, cy] = s.c;
      const R = s.r;
      // ∮ (x dy − y dx)/2 para x = cx + R cos a, y = cy + R sin a
      const F = (a) => (R * R * a + cx * R * Math.sin(a) - cy * R * Math.cos(a)) / 2;
      A += F(s.a1) - F(s.a0);
    } else {
      // integração numérica (Simpson em u), alta precisão
      const n = 400;
      const u0 = s.t0 * s.t0;
      const u1 = s.t1 * s.t1;
      const h = (u1 - u0) / n;
      let sum = 0;
      for (let i = 0; i <= n; i++) {
        const t = Math.sqrt(u0 + h * i);
        const [x, y] = involutePoint(g, s.side, t);
        const [dx, dy] = involuteDu(g, s.side, t);
        const f = (x * dy - y * dx) / 2;
        sum += f * (i === 0 || i === n ? 1 : i % 2 ? 4 : 2);
      }
      A += (sum * h) / 3;
    }
  }
  return A * g.z;
}

/**
 * Meia espessura angular do material do dente no raio r (dente centrado em θ = 0).
 *   r ≤ rf  → Infinity (sempre material)    r > ra → −Infinity (nunca material)
 */
export function halfAngleAt(g, r) {
  if (r <= g.rf) return Infinity;
  if (r > g.ra) return -Infinity;
  if (r >= g.rStart) {
    if (r < g.rb) return g.psiB; // (rStart = rb neste caso; segurança numérica)
    const al = Math.acos(g.rb / r);
    return g.psiB - (Math.tan(al) - al);
  }
  // abaixo da base
  if (g.rho > 0 && r < g.rt) {
    const cosG = (r * r + g.rc * g.rc - g.rho * g.rho) / (2 * r * g.rc);
    const gam = Math.acos(Math.max(-1, Math.min(1, cosG)));
    return g.thetaC - gam;
  }
  return g.psiB;
}

/**
 * Penetração (mm, ≥ 0) de um ponto q (no referencial da engrenagem) no material dela.
 */
export function penetration(g, q) {
  const r = Math.hypot(q[0], q[1]);
  if (r > g.ra) return 0;
  if (r <= g.rf) return g.rf - r + 1; // dentro do corpo: falha grosseira
  const pitchA = (2 * Math.PI) / g.z;
  let d = Math.atan2(q[1], q[0]);
  d = d - pitchA * Math.round(d / pitchA); // ângulo até o centro do dente mais próximo
  const psi = halfAngleAt(g, r);
  return Math.max(0, (psi - Math.abs(d)) * r);
}
