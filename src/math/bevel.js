// @ts-check
/**
 * Par de engrenagens CÔNICAS DE DENTES RETOS, eixos concorrentes a 90°.
 *
 * Modelo: dente de EVOLVENTE ESFÉRICA (a forma exata para cônicas conjugadas). Todo o flanco
 * é uma superfície cônica com vértice no ápice do cone primitivo: cada seção esférica de raio R
 * é a mesma curva escalada por R. Proporções do dente (ISO 23509 / DIN 3971, profundidade
 * decrescente) medidas na extremidade externa (calcanhar):
 *   d = m·z · tan δ1 = z1/z2 (Σ = 90°) · Re = d/(2 sin δ) · ha = m(1+x) · hf = m(1,25−x)
 *   θa = atan(ha/Re) · θf = atan(hf/Re) · δa = δ+θa · δf = δ−θf · sin δb = sin δ · cos α
 *
 * Referencial de cada engrenagem: ápice na origem, eixo +Z, o corpo fica em Z > 0.
 * Dente 0 centrado no azimute 0 (plano XZ, lado +X).
 * Conjunto: Eng. 1 como está; Eng. 2 girada de R2 em torno do próprio eixo e depois +90° em
 * torno de Y (eixo da Eng. 2 = +X). As duas tocam ao longo da geratriz comum no plano XZ.
 *
 * Grandezas angulares em radianos; comprimentos em mm.
 */

const DEG = Math.PI / 180;

// --------------------------------------------------------------------------- evolvente esférica
/** Ângulo de rolamento ψ no cone de ângulo σ (σ ≥ δb). */
const psiAt = (g, sigma) => Math.acos(Math.min(1, Math.cos(sigma) / Math.cos(g.deltaB)));

/** Azimute η(σ) do ponto da evolvente esférica que parte do azimute 0 sobre o cone de base. */
export function sphEta(g, sigma) {
  if (sigma <= g.deltaB) return 0;
  const psi = psiAt(g, sigma);
  const phi = psi / Math.sin(g.deltaB);
  const sb = Math.sin(g.deltaB);
  const px = Math.cos(psi) * sb * Math.cos(phi) + Math.sin(psi) * Math.sin(phi);
  const py = Math.cos(psi) * sb * Math.sin(phi) - Math.sin(psi) * Math.cos(phi);
  return Math.atan2(py, px);
}

/** Direção unitária (ápice → ponto) para ângulo de cone σ e azimute A. */
export const dirOf = (sigma, A) => [Math.sin(sigma) * Math.cos(A), Math.sin(sigma) * Math.sin(A), Math.cos(sigma)];

// --------------------------------------------------------------------------- dados de uma engrenagem
function bevelGear({ label, key, z, x, m, alpha, delta, jt, Re, b, bore, hubLength, hubDiameter }) {
  const d = m * z;
  const ha = m * (1 + x);
  const hf = m * (1.25 - x);
  const thetaA = Math.atan(ha / Re);
  const thetaF = Math.atan(hf / Re);
  const deltaA = delta + thetaA;
  const deltaF = delta - thetaF;
  const deltaB = Math.asin(Math.sin(delta) * Math.cos(alpha));
  const Ri = Re - b;
  const g = { type: 'bevel', label, key, z, x, m, alpha, delta, deltaA, deltaF, deltaB, thetaA, thetaF, Re, Ri, b, bore, hubLength, hubDiameter, d, ha, hf };

  const s = m * (Math.PI / 2 + 2 * x * Math.tan(alpha)) - jt / 2; // espessura no primitivo (calcanhar)
  g.tauP = s / d; // meia espessura em azimute
  g.tauB = g.tauP + sphEta(g, delta);
  g.tauA = g.tauB - sphEta(g, deltaA);
  if (deltaF >= deltaB) {
    g.sigmaStart = deltaF;
    g.rootHalf = g.tauB - sphEta(g, deltaF);
  } else {
    g.sigmaStart = deltaB;
    g.rootHalf = g.tauB;
  }
  g.tipThk = 2 * g.tauA * Re * Math.sin(deltaA); // espessura (arco) no topo, no calcanhar

  // pontos do meridiano (r, z) — interseções dos raios do ápice com os cones frontal e traseiro
  const at = (R, sigma) => { const t = R / Math.cos(sigma - delta); return [t * Math.sin(sigma), t * Math.cos(sigma)]; };
  g.Ptr = at(Ri, deltaF); // pé, extremidade interna (pé do dente no "dedão")
  g.Ptt = at(Ri, deltaA); // topo, interna
  g.Pht = at(Re, deltaA); // topo, externa (calcanhar)
  g.Phr = at(Re, deltaF); // pé, externa
  g.zFront = g.Ptr[1];
  g.zBack = g.Phr[1];
  g.zMin = Math.min(g.Ptr[1], g.Ptt[1]);
  g.da = 2 * g.Pht[0];
  g.df = 2 * g.Phr[0];
  g.dfi = 2 * g.Ptr[0];
  g.zv = z / Math.cos(delta);
  g.xMin = 1 - (g.zv * Math.sin(alpha) ** 2) / 2;
  g.ra = g.Pht[0];
  g.hand = '—';
  return g;
}

/** Meia espessura (azimute) do material no ângulo de cone σ. */
export function sphHalfAngle(g, sigma) {
  if (sigma <= g.deltaF) return Infinity;
  if (sigma > g.deltaA) return -Infinity;
  if (sigma >= g.sigmaStart) return g.tauB - sphEta(g, sigma);
  return g.tauB;
}

/** Penetração (mm, medida na esfera Re) de uma direção w (referencial da engrenagem). */
export function sphPenetration(g, w) {
  const sigma = Math.acos(Math.max(-1, Math.min(1, w[2] / Math.hypot(w[0], w[1], w[2]))));
  if (sigma > g.deltaA) return 0;
  if (sigma <= g.deltaF) return (g.deltaF - sigma) * g.Re + 1;
  const pitchA = (2 * Math.PI) / g.z;
  let A = Math.atan2(w[1], w[0]);
  A -= pitchA * Math.round(A / pitchA);
  return Math.max(0, (sphHalfAngle(g, sigma) - Math.abs(A)) * g.Re * Math.sin(sigma));
}

// --------------------------------------------------------------------------- contorno (σ, A)
/**
 * Segmentos de UM dente, CCW em azimute. Tipos:
 *  { type:'circ', sigma, A0, A1 }   arco de círculo (σ constante): pé e topo
 *  { type:'mer', A, s0, s1 }        trecho meridiano (A constante): abaixo do cone de base
 *  { type:'inv', side, s0, s1 }     evolvente esférica de σ = s0 a s1
 */
export function bevelToothSegments(g) {
  const segs = [];
  const pitchA = (2 * Math.PI) / g.z;
  if (pitchA - 2 * g.rootHalf > 1e-9) segs.push({ type: 'circ', sigma: g.deltaF, A0: -pitchA + g.rootHalf, A1: -g.rootHalf, tag: 'root' });
  const below = g.deltaF < g.deltaB;
  if (below) segs.push({ type: 'mer', A: -g.tauB, s0: g.deltaF, s1: g.deltaB, tag: 'radial' });
  segs.push({ type: 'inv', side: -1, s0: g.sigmaStart, s1: g.deltaA, tag: 'flank' });
  segs.push({ type: 'circ', sigma: g.deltaA, A0: -g.tauA, A1: g.tauA, tag: 'tip' });
  segs.push({ type: 'inv', side: 1, s0: g.deltaA, s1: g.sigmaStart, tag: 'flank' });
  if (below) segs.push({ type: 'mer', A: g.tauB, s0: g.deltaB, s1: g.deltaF, tag: 'radial' });
  return segs;
}

/** Pontos (σ, A) de um segmento. */
export function sampleBevelSegment(g, s, opts = {}) {
  if (s.type === 'mer') return [[s.s0, s.A], [s.s1, s.A]];
  if (s.type === 'circ') {
    const step = opts.arcStep ?? 3 * DEG;
    const n = Math.max(1, Math.ceil(Math.abs(s.A1 - s.A0) / step));
    const out = [];
    for (let i = 0; i <= n; i++) out.push([s.sigma, s.A0 + ((s.A1 - s.A0) * i) / n]);
    return out;
  }
  // evolvente: amostragem uniforme em ψ² (mais densa perto da base)
  const n = opts.invPoints ?? 14;
  const p0 = s.s0 <= g.deltaB ? 0 : psiAt(g, s.s0) ** 2;
  const p1 = s.s1 <= g.deltaB ? 0 : psiAt(g, s.s1) ** 2;
  const out = [];
  for (let i = 0; i <= n; i++) {
    const psi = Math.sqrt(p0 + ((p1 - p0) * i) / n);
    const sigma = Math.acos(Math.cos(psi) * Math.cos(g.deltaB));
    const sg = i === 0 ? s.s0 : i === n ? s.s1 : Math.max(sigma, g.deltaB);
    out.push([sg, s.side * (g.tauB - sphEta(g, sg))]);
  }
  return out;
}

/** Contorno fechado completo em (σ, A), sem repetir o primeiro ponto. */
export function bevelOutline(g, opts = {}) {
  const tooth = [];
  for (const s of bevelToothSegments(g)) {
    const p = sampleBevelSegment(g, s, opts);
    for (let i = 0; i < p.length - 1; i++) tooth.push(p[i]);
  }
  const out = [];
  const pitchA = (2 * Math.PI) / g.z;
  for (let k = 0; k < g.z; k++) for (const [sg, A] of tooth) out.push([sg, A + k * pitchA]);
  return out;
}

// --------------------------------------------------------------------------- montagem
/** Gira v em torno de Z. */
const rotZ = ([x, y, z], a) => [Math.cos(a) * x - Math.sin(a) * y, Math.sin(a) * x + Math.cos(a) * y, z];
/** Local da Eng. 2 → mundo: Ry(+90°) · Rz(θ2). */
export const g2ToWorld = (v, th2) => { const [x, y, z] = rotZ(v, th2); return [z, y, -x]; };
const worldToG2 = ([x, y, z], th2) => rotZ([-z, y, x], -th2);

/** Varredura numérica de interferência na esfera de raio Re (um passo angular da Eng. 1). */
export function sweepBevel(g1, g2, R2, steps = 120) {
  const p1 = bevelOutline(g1, { invPoints: 24, arcStep: 1.5 * DEG }).map(([s, A]) => dirOf(s, A));
  const p2 = bevelOutline(g2, { invPoints: 24, arcStep: 1.5 * DEG }).map(([s, A]) => dirOf(s, A));
  const ratio = g1.z / g2.z;
  const pitch1 = (2 * Math.PI) / g1.z;
  let maxPen = 0;
  let worstTheta1 = 0;
  const cosA1 = Math.cos(g1.deltaA);
  const cosA2 = Math.cos(g2.deltaA);
  for (let i = 0; i < steps; i++) {
    const th1 = (pitch1 * i) / steps;
    const th2 = R2 - th1 * ratio;
    for (const w of p2) {
      const q = rotZ(g2ToWorld(w, th2), -th1);
      if (q[2] < cosA1) continue;
      const pen = sphPenetration(g1, q);
      if (pen > maxPen) { maxPen = pen; worstTheta1 = th1; }
    }
    for (const w of p1) {
      const q = worldToG2(rotZ(w, th1), th2);
      if (q[2] < cosA2) continue;
      const pen = sphPenetration(g2, q);
      if (pen > maxPen) { maxPen = pen; worstTheta1 = th1; }
    }
  }
  return { maxPen, worstTheta1 };
}

// --------------------------------------------------------------------------- cálculo do par
/**
 * @param {any} input  formato de DEFAULT_INPUT com type = 'bevel'. Usa: mn (módulo externo m),
 *   alphaNDeg, jn, g1/g2.{zMode, z, daTarget, bore, hubLength, hubDiameter}, g1.width (largura b,
 *   comum), g2.x (deslocamento do pinhão; x1 = −x2).
 */
export function computeBevelDesign(input) {
  const errors = [];
  const warnings = [];
  const notes = [];
  const err = (field, msg) => errors.push({ field, msg });
  const warn = (field, msg) => warnings.push({ field, msg });
  const note = (field, msg) => notes.push({ field, msg });
  const num = (field, v, min, max, label, { integer = false, minInclusive = true } = {}) => {
    if (typeof v !== 'number' || !Number.isFinite(v)) { err(field, `${label}: valor inválido.`); return false; }
    if (integer && !Number.isInteger(v)) { err(field, `${label}: deve ser um número inteiro.`); return false; }
    if ((minInclusive ? v < min : v <= min) || v > max) { err(field, `${label}: deve estar entre ${min} e ${max} (atual ${v}).`); return false; }
    return true;
  };

  num('mn', input.mn, 0.1, 50, 'Módulo m (mm)');
  num('alphaNDeg', input.alphaNDeg, 14.5, 30, 'Ângulo de pressão α (°)');
  num('jn', input.jn, 0, 2, 'Folga normal jn (mm)');
  num('g1.width', input.g1.width, 0, 2000, 'Largura do dente b (mm)', { minInclusive: false });
  num('g2.x', input.g2.x, -0.8, 0.8, 'Deslocamento de perfil x₂ (pinhão)');
  for (const k of ['g1', 'g2']) {
    const gi = input[k];
    const L = k === 'g1' ? 'Eng. 1' : 'Eng. 2';
    if (gi.zMode === 'da') num(`${k}.daTarget`, gi.daTarget, 1, 5000, `${L}: diâmetro externo desejado (mm)`);
    else num(`${k}.z`, gi.z, 5, 500, `${L}: número de dentes z`, { integer: true });
    num(`${k}.bore`, gi.bore, 0, 5000, `${L}: diâmetro do furo (mm)`);
    num(`${k}.hubLength`, gi.hubLength, 0, 5000, `${L}: comprimento do cubo (mm)`);
    if (gi.hubLength > 0) num(`${k}.hubDiameter`, gi.hubDiameter, 0, 5000, `${L}: diâmetro do cubo (mm)`, { minInclusive: false });
  }
  if (input.jn > 0 && input.jn >= 0.5 * input.mn) err('jn', 'Folga normal jn deve ser menor que 0,5·m.');
  if (errors.length) return { ok: false, errors, warnings, notes };

  const m = input.mn;
  const alpha = input.alphaNDeg * DEG;
  const x2 = input.g2.x;
  const x1 = -x2;
  const b = input.g1.width;

  // z a partir do diâmetro externo desejado (da ≈ m·z + 2·m·cos δ; resolve com 2 iterações)
  const zOf = (k, zOther) => {
    const gi = input[k];
    if (gi.zMode !== 'da') return gi.z;
    let z = Math.round(gi.daTarget / m);
    for (let it = 0; it < 3; it++) {
      const zo = typeof zOther === 'number' ? zOther : z;
      const delta = k === 'g1' ? Math.atan2(z, zo) : Math.atan2(z, zo);
      const xk = k === 'g1' ? x1 : x2;
      z = Math.round((gi.daTarget - 2 * m * (1 + xk) * Math.cos(delta)) / m);
    }
    return z;
  };
  const z1guess = input.g1.zMode === 'da' ? Math.round(input.g1.daTarget / m) : input.g1.z;
  const z2guess = input.g2.zMode === 'da' ? Math.round(input.g2.daTarget / m) : input.g2.z;
  const z1 = zOf('g1', z2guess);
  const z2 = zOf('g2', z1);
  for (const [k, z] of [['g1', z1], ['g2', z2]]) {
    if (!(z >= 5)) err(input[k].zMode === 'da' ? `${k}.daTarget` : `${k}.z`, `${k === 'g1' ? 'Eng. 1' : 'Eng. 2'}: resulta em z = ${z} (< 5 dentes).`);
  }
  if (errors.length) return { ok: false, errors, warnings, notes };

  const delta1 = Math.atan2(z1, z2);
  const delta2 = Math.PI / 2 - delta1;
  const Re = (m * z1) / (2 * Math.sin(delta1));
  const jt = input.jn / Math.cos(alpha);

  if (b >= 0.5 * Re) {
    err('g1.width', `Largura b = ${b} mm ≥ metade da geratriz Re = ${Re.toFixed(2)} mm: os dentes ficariam minúsculos perto do ápice. Use b ≤ Re/3 = ${(Re / 3).toFixed(2)} mm.`);
    return { ok: false, errors, warnings, notes };
  }
  if (b > Re / 3 + 1e-9) warn('g1.width', `Largura b = ${b} mm > Re/3 = ${(Re / 3).toFixed(2)} mm (limite usual para cônicas).`);
  if (b > 10 * m) warn('g1.width', `Largura b = ${b} mm > 10·m: acima do recomendado para o módulo.`);

  const common = { m, alpha, jt, Re, b };
  const g1 = bevelGear({ ...common, label: 'Eng. 1', key: 'g1', z: z1, x: x1, delta: delta1, bore: input.g1.bore, hubLength: input.g1.hubLength, hubDiameter: input.g1.hubDiameter });
  const g2 = bevelGear({ ...common, label: 'Eng. 2', key: 'g2', z: z2, x: x2, delta: delta2, bore: input.g2.bore, hubLength: input.g2.hubLength, hubDiameter: input.g2.hubDiameter });

  // ---------------------------------------------------------------- verificações por engrenagem
  for (const g of [g1, g2]) {
    const f = (s) => `${g.key}.${s}`;
    const zField = input[g.key].zMode === 'da' ? f('daTarget') : f('z');
    if (input[g.key].zMode === 'da') note(zField, `${g.label}: z = ${g.z} calculado do diâmetro externo desejado → dₐ real = ${g.da.toFixed(3)} mm.`);
    if (g.deltaA >= 89 * DEG) err(zField, `${g.label}: ângulo do cone de topo ${(g.deltaA / DEG).toFixed(1)}° ≥ 89° (relação de transmissão alta demais para este modelo).`);
    if (g.tauA <= 0) err('g2.x', `${g.label}: dente pontiagudo no topo. Reduza |x|.`);
    else if (g.tipThk < 0.25 * m) warn('g2.x', `${g.label}: espessura no topo ${g.tipThk.toFixed(3)} mm < 0,25·m.`);
    if (g.rootHalf >= Math.PI / g.z) err(zField, `${g.label}: vão entre dentes fechado no pé.`);
    if (g.x < g.xMin - 1e-9) warn('g2.x', `${g.label}: z virtual = ${g.zv.toFixed(1)} com x = ${g.x.toFixed(3)} sofreria rebaixamento se gerada (x mínimo ≈ ${g.xMin.toFixed(3)}). Use x₂ positivo no pinhão.`);
    const rToe = g.Ptr[0];
    if (g.bore > 0) {
      const rim = rToe - g.bore / 2;
      if (rim < 0.5 * m) err(f('bore'), `${g.label}: furo ${g.bore} mm grande demais — o pé no lado interno tem diâmetro ${(2 * rToe).toFixed(2)} mm (aro mínimo 0,5·m).`);
      else if (rim < 1.5 * m) warn(f('bore'), `${g.label}: aro de ${rim.toFixed(2)} mm entre o furo e o pé interno (< 1,5·m).`);
    }
    if (g.hubLength > 0) {
      if (g.hubDiameter <= g.bore + m) err(f('hubDiameter'), `${g.label}: diâmetro do cubo deve ser maior que furo + m (${(g.bore + m).toFixed(2)} mm).`);
      if (g.hubDiameter / 2 > g.Phr[0]) err(f('hubDiameter'), `${g.label}: cubo (${g.hubDiameter} mm) maior que o diâmetro de pé externo (${g.df.toFixed(2)} mm).`);
    }
  }
  // cubo de uma não pode invadir a outra (a outra começa em z_mín ao longo do eixo perpendicular)
  for (const [g, o] of [[g1, g2], [g2, g1]]) {
    if (g.hubLength > 0 && g.hubDiameter / 2 >= o.zMin - 0.25 * m) {
      err(`${g.key}.hubDiameter`, `${g.label}: cubo de raio ${(g.hubDiameter / 2).toFixed(2)} mm colide com a ${o.label} (que começa a ${o.zMin.toFixed(2)} mm do ápice). Máximo ≈ ${(o.zMin - 0.25 * m).toFixed(2)} mm de raio.`);
    }
  }
  if (z2 > z1) warn('g2.z', 'A secundária (Eng. 2) tem mais dentes que a principal (Eng. 1). Permitido, mas inverte a função esperada.');

  // ---------------------------------------------------------------- engrenamento (engrenagens virtuais de Tredgold)
  const rv = (g) => g.d / (2 * Math.cos(g.delta));
  const rv1 = rv(g1), rv2 = rv(g2);
  const L = (g, r) => Math.sqrt((r + g.ha) ** 2 - (r * Math.cos(alpha)) ** 2);
  const epsAlpha = (L(g1, rv1) + L(g2, rv2) - (rv1 + rv2) * Math.sin(alpha)) / (Math.PI * m * Math.cos(alpha));
  if (epsAlpha < 1) err('pair', `Razão de contato εα = ${epsAlpha.toFixed(3)} < 1.`);
  else if (epsAlpha < 1.2) warn('pair', `Razão de contato εα = ${epsAlpha.toFixed(3)} baixa (recomendado ≥ 1,2).`);

  const R2 = Math.PI - Math.PI / z2;
  let sweep = null;
  if (errors.length === 0) {
    sweep = sweepBevel(g1, g2, R2);
    if (sweep.maxPen > 1e-4 * m) err('pair', `Interferência entre dentes na simulação do engrenamento: penetração máxima ${sweep.maxPen.toFixed(4)} mm (θ₁ = ${(sweep.worstTheta1 / DEG).toFixed(2)}°). Aumente x₂ ou z₂.`);
  }
  note('pair', 'Cônica de dentes retos (evolvente esférica). Engrenagens cônicas espirais/Zerol não são suportadas.');

  const pair = {
    type: 'bevel', m, mn: m, alpha, alphaNDeg: input.alphaNDeg, Re, Ri: Re - b, b,
    delta1, delta2, sigmaDeg: 90, ratio: z1 / z2, epsAlpha, jn: input.jn, jt, R2, sweep,
    zv1: g1.zv, zv2: g2.zv, a: 0, betaDeg: 0,
  };
  return { ok: errors.length === 0, errors, warnings, notes, g1, g2, pair };
}
