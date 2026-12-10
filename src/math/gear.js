// @ts-check
/**
 * Cálculos geométricos de um par de engrenagens cilíndricas helicoidais externas
 * (eixos paralelos, ângulo entre eixos 0°), seguindo as relações de ISO 21771 / DIN 3960.
 *
 * Módulo puro: não depende de interface, Three.js nem OCCT.
 *
 * Convenções
 *  - Unidades: mm e radianos (os campos terminados em "Deg" estão em graus).
 *  - Perfil de referência: cremalheira ISO 53 com ha* = 1, hf* = 1,25, ângulo de pressão αn.
 *  - Engrenagem 1 = principal, Engrenagem 2 = secundária (pinhão).
 *  - Hélice à direita ("R") = os dentes giram no sentido anti-horário ao subir em +Z (sinal +1).
 *  - Mesmo módulo normal, ângulo de pressão e ângulo de hélice nas duas engrenagens;
 *    sentidos de hélice opostos (obrigatório para eixos paralelos externos).
 */

import { sweepInterference } from './interference.js';

export const DEG = Math.PI / 180;

/** Função evolvente: inv(α) = tan α − α */
export const inv = (a) => Math.tan(a) - a;

/** Inversa da função evolvente (Newton). Retorna α tal que inv(α) = y, y > 0. */
export function invInverse(y) {
  if (!(y > 0)) return NaN;
  let a = Math.cbrt(3 * y); // inv(a) > a³/3, então este chute fica acima da raiz: convergência monotônica
  for (let i = 0; i < 60; i++) {
    const t = Math.tan(a);
    const step = (t - a - y) / (t * t);
    a -= step;
    if (Math.abs(step) < 1e-15) break;
  }
  return a;
}

/** Parâmetros iniciais da aplicação. */
export const DEFAULT_INPUT = Object.freeze({
  type: 'helical', // 'helical' (eixos paralelos) | 'bevel' (cônicas retas a 90°, ver bevel.js)
  mn: 1.5, // módulo normal (mm)
  alphaNDeg: 20, // ângulo de pressão normal (°)
  betaDeg: 20, // ângulo de hélice no diâmetro primitivo (°)
  hand1: 'R', // sentido da hélice da engrenagem 1 ('R' direita | 'L' esquerda); a 2 é sempre oposta
  jn: 0, // folga normal de projeto entre flancos (mm), repartida igualmente entre as duas
  cdMode: 'auto', // 'auto': a vem de x1 + x2 | 'manual': a é dado e x2 é calculado
  cdManual: 46.5,
  g1: { zMode: 'z', z: 40, daTarget: 67, x: 0, bore: 8, width: 12, hubLength: 0, hubDiameter: 16 },
  g2: { zMode: 'z', z: 18, daTarget: 32, x: 0, bore: 5, width: 12, hubLength: 0, hubDiameter: 10 },
});

/** Valores sugeridos ao trocar para cônicas (largura ≤ Re/3). */
export const BEVEL_PRESET = Object.freeze({
  mn: 1.5, alphaNDeg: 20, jn: 0,
  g1: { zMode: 'z', z: 30, width: 8, bore: 8, hubLength: 0, hubDiameter: 14 },
  g2: { zMode: 'z', z: 15, x: 0.3, bore: 5, hubLength: 6, hubDiameter: 10 },
});

/**
 * @typedef {{ field: string, msg: string }} Message
 */

/**
 * Calcula todo o par: dimensões, deslocamentos de perfil, distância entre centros, razões de
 * contato e verificações. Não gera geometria 3D.
 *
 * @param {any} input  objeto no formato de DEFAULT_INPUT
 * @returns {{ ok: boolean, errors: Message[], warnings: Message[], notes: Message[],
 *             g1?: any, g2?: any, pair?: any }}
 */
export function computeDesign(input) {
  /** @type {Message[]} */ const errors = [];
  /** @type {Message[]} */ const warnings = [];
  /** @type {Message[]} */ const notes = [];
  const err = (field, msg) => errors.push({ field, msg });
  const warn = (field, msg) => warnings.push({ field, msg });
  const note = (field, msg) => notes.push({ field, msg });

  // ---------------------------------------------------------------- 1. consistência das entradas
  const num = (field, v, min, max, label, { integer = false, minInclusive = true } = {}) => {
    if (typeof v !== 'number' || !Number.isFinite(v)) {
      err(field, `${label}: valor inválido.`);
      return false;
    }
    if (integer && !Number.isInteger(v)) {
      err(field, `${label}: deve ser um número inteiro.`);
      return false;
    }
    if ((minInclusive ? v < min : v <= min) || v > max) {
      err(field, `${label}: deve estar entre ${min} e ${max} (atual ${v}).`);
      return false;
    }
    return true;
  };

  num('mn', input.mn, 0.1, 50, 'Módulo normal mn (mm)');
  num('alphaNDeg', input.alphaNDeg, 14.5, 30, 'Ângulo de pressão αn (°)');
  num('betaDeg', input.betaDeg, 0, 45, 'Ângulo de hélice β (°)');
  num('jn', input.jn, 0, 2, 'Folga normal jn (mm)');
  if (input.hand1 !== 'R' && input.hand1 !== 'L') err('hand1', 'Sentido da hélice deve ser direita ou esquerda.');
  for (const k of ['g1', 'g2']) {
    const gi = input[k];
    const L = k === 'g1' ? 'Eng. 1' : 'Eng. 2';
    if (gi.zMode === 'da') num(`${k}.daTarget`, gi.daTarget, 1, 5000, `${L}: diâmetro externo desejado (mm)`);
    else num(`${k}.z`, gi.z, 5, 500, `${L}: número de dentes z`, { integer: true });
    num(`${k}.width`, gi.width, 0, 2000, `${L}: largura b (mm)`, { minInclusive: false });
    num(`${k}.bore`, gi.bore, 0, 5000, `${L}: diâmetro do furo (mm)`);
    if (k === 'g1' || input.cdMode === 'auto') num(`${k}.x`, gi.x, -1, 2, `${L}: deslocamento de perfil x`);
  }
  if (input.cdMode === 'manual') num('cdManual', input.cdManual, 0.1, 20000, 'Distância entre centros a (mm)');
  if (input.jn > 0 && input.jn >= 0.5 * input.mn) err('jn', 'Folga normal jn deve ser menor que 0,5·mn.');
  if (errors.length) return { ok: false, errors, warnings, notes };

  // ---------------------------------------------------------------- 2. grandezas comuns
  const mn = input.mn;
  const an = input.alphaNDeg * DEG;
  const beta = input.betaDeg * DEG;
  const mt = mn / Math.cos(beta);
  const at = Math.atan(Math.tan(an) / Math.cos(beta));
  const betaB = Math.atan(Math.tan(beta) * Math.cos(at));
  const pn = Math.PI * mn;
  const pt = Math.PI * mt;
  const pbt = pt * Math.cos(at); // passo de base transversal

  // número de dentes (digitado ou calculado a partir do diâmetro externo desejado)
  const resolveZ = (k) => {
    const gi = input[k];
    if (gi.zMode !== 'da') return gi.z;
    const z = Math.round(((gi.daTarget - 2 * mn * (1 + (gi.x || 0))) * Math.cos(beta)) / mn);
    return z;
  };
  const z1 = resolveZ('g1');
  const z2 = resolveZ('g2');
  for (const [k, z] of [['g1', z1], ['g2', z2]]) {
    if (z < 5) {
      const fld = input[k].zMode === 'da' ? `${k}.daTarget` : `${k}.z`;
      err(fld, `${k === 'g1' ? 'Eng. 1' : 'Eng. 2'}: o diâmetro externo pedido resulta em z = ${z} (< 5 dentes). Aumente o diâmetro ou reduza o módulo.`);
    }
  }
  if (errors.length) return { ok: false, errors, warnings, notes };

  const zs = z1 + z2;
  const d1 = z1 * mt;
  const d2 = z2 * mt;
  const a0 = (d1 + d2) / 2; // distância entre centros de referência (x1 + x2 = 0)

  // ---------------------------------------------------------------- 3. distância entre centros e deslocamentos
  let x1 = input.g1.x;
  let x2;
  let a;
  let awt;
  if (input.cdMode === 'manual') {
    a = input.cdManual;
    const c = (a0 * Math.cos(at)) / a;
    if (!(c < 1)) {
      err('cdManual', `Distância entre centros ${a.toFixed(3)} mm é pequena demais: o mínimo geométrico é ${(a0 * Math.cos(at)).toFixed(3)} mm (e na prática bem maior, por causa do rebaixamento).`);
      return { ok: false, errors, warnings, notes };
    }
    awt = Math.acos(c);
    const sumX = (zs * (inv(awt) - inv(at))) / (2 * Math.tan(an));
    x2 = sumX - x1;
    note('cdManual', `Distância manual: Σx = ${sumX.toFixed(4)} calculado; x₂ = Σx − x₁ = ${x2.toFixed(4)}.`);
    if (x2 < -1 || x2 > 2) err('cdManual', `Esta distância exige x₂ = ${x2.toFixed(3)}, fora da faixa −1 … 2. Ajuste a distância ou x₁.`);
  } else {
    x2 = input.g2.x;
    const y = inv(at) + (2 * Math.tan(an) * (x1 + x2)) / zs;
    if (!(y > 0)) {
      err('g1.x', 'A soma x₁ + x₂ é negativa demais: não existe ângulo de operação.');
      return { ok: false, errors, warnings, notes };
    }
    awt = invInverse(y);
    a = (a0 * Math.cos(at)) / Math.cos(awt);
  }
  if (errors.length) return { ok: false, errors, warnings, notes };

  const sumX = x1 + x2;
  let k = sumX - (a - a0) / mn; // encurtamento do adendo para manter a folga de pé padrão (0,25·mn)
  if (k < 1e-12) k = 0;

  // folga normal → transversal (na circunferência de operação), repartida entre as duas engrenagens
  const jt = input.jn / (Math.cos(at) * Math.cos(betaB));

  const sign1 = input.hand1 === 'R' ? 1 : -1;
  const common = { mn, an, beta, at, mt, k, jt, betaB };
  const g1 = gearGeometry({ ...common, label: 'Eng. 1', key: 'g1', z: z1, x: x1, b: input.g1.width, bore: input.g1.bore, sign: sign1 });
  const g2 = gearGeometry({ ...common, label: 'Eng. 2', key: 'g2', z: z2, x: x2, b: input.g2.width, bore: input.g2.bore, sign: -sign1 });

  // ---------------------------------------------------------------- 4. verificações por engrenagem
  for (const g of [g1, g2]) {
    const f = (s) => `${g.key}.${s}`;
    const zField = input[g.key].zMode === 'da' ? f('daTarget') : f('z');
    if (input[g.key].zMode === 'da') {
      note(zField, `${g.label}: z = ${g.z} calculado do diâmetro externo desejado ${input[g.key].daTarget} mm → da real = ${g.da.toFixed(3)} mm.`);
    }
    if (g.psiA <= 0) {
      err(f('x'), `${g.label}: dente pontiagudo (espessura no topo ≤ 0). Reduza x ou aumente z.`);
    } else if (g.san < 0.25 * mn) {
      warn(f('x'), `${g.label}: espessura normal no topo ${g.san.toFixed(3)} mm < 0,25·mn (${(0.25 * mn).toFixed(3)} mm): dente quase pontiagudo.`);
    }
    if (g.rootHalfAngle >= Math.PI / g.z) {
      err(zField, `${g.label}: vão entre dentes fechado no pé (flancos vizinhos se cruzam acima do diâmetro de pé). Aumente z ou reduza x.`);
    }
    if (g.x < g.xMin - 1e-9) {
      warn(f('x'), `${g.label}: z = ${g.z} com x = ${g.x.toFixed(3)} sofreria rebaixamento (undercut) se fresada por geração (x mínimo ≈ ${g.xMin.toFixed(3)}). O modelo usa pé radial simplificado; prefira x ≥ ${g.xMin.toFixed(3)}.`);
    }
    if (g.bore > 0) {
      const rim = (g.df - g.bore) / 2;
      if (g.bore >= g.df || rim < 0.5 * mn) {
        err(f('bore'), `${g.label}: furo ${g.bore} mm deixa aro de ${rim.toFixed(2)} mm abaixo do pé (df = ${g.df.toFixed(2)} mm). Mínimo 0,5·mn = ${(0.5 * mn).toFixed(2)} mm.`);
      } else if (rim < 2 * mn) {
        warn(f('bore'), `${g.label}: aro abaixo do pé de ${rim.toFixed(2)} mm (< 2·mn = ${(2 * mn).toFixed(2)} mm): pode ser frágil.`);
      }
    }
    if (g.b > 20 * mn) warn(f('width'), `${g.label}: largura b = ${g.b} mm > 20·mn: muito larga para o módulo (sensível a desalinhamento).`);
  }
  if (z2 > z1) warn('g2.z', 'A secundária (Eng. 2) tem mais dentes que a principal (Eng. 1). Permitido, mas inverte a função esperada.');

  // ---------------------------------------------------------------- 5. engrenamento
  const L1 = Math.sqrt(g1.ra ** 2 - g1.rb ** 2);
  const L2 = Math.sqrt(g2.ra ** 2 - g2.rb ** 2);
  const lineOfCenters = a * Math.sin(awt); // segmento T1T2 da linha de ação
  // contato no início/fim medido a partir de T1 e T2 (deve cair sobre a parte evolvente de cada flanco)
  const g1Low = lineOfCenters - L2;
  const g2Low = lineOfCenters - L1;
  const g1FormLen = Math.sqrt(Math.max(0, g1.rStart ** 2 - g1.rb ** 2));
  const g2FormLen = Math.sqrt(Math.max(0, g2.rStart ** 2 - g2.rb ** 2));
  const tolL = 1e-9 * a;
  if (g1Low < g1FormLen - tolL) {
    err('g1.x', `Interferência evolvente: o topo da Eng. 2 toca a Eng. 1 abaixo do início do perfil evolvente (diâmetro ${(2 * Math.hypot(g1.rb, Math.max(0, g1Low))).toFixed(3)} mm < ${(2 * g1.rStart).toFixed(3)} mm). Aumente x₁ ou z₁.`);
  }
  if (g2Low < g2FormLen - tolL) {
    err('g2.x', `Interferência evolvente: o topo da Eng. 1 toca a Eng. 2 abaixo do início do perfil evolvente (diâmetro ${(2 * Math.hypot(g2.rb, Math.max(0, g2Low))).toFixed(3)} mm < ${(2 * g2.rStart).toFixed(3)} mm). Aumente x₂ ou z₂.`);
  }
  const epsAlpha = (L1 + L2 - lineOfCenters) / pbt;
  const bMin = Math.min(g1.b, g2.b);
  const epsBeta = (bMin * Math.sin(beta)) / pn;
  const epsGamma = epsAlpha + epsBeta;
  if (epsAlpha < 1) {
    err('cdManual', `Razão de contato transversal εα = ${epsAlpha.toFixed(3)} < 1: o engrenamento não é contínuo no plano transversal.`);
  } else if (epsAlpha < 1.2) {
    warn('cdManual', `Razão de contato εα = ${epsAlpha.toFixed(3)} baixa (recomendado ≥ 1,2).`);
  }
  if (beta > 0 && epsBeta < 1) {
    note('g1.width', `Recobrimento helicoidal εβ = ${epsBeta.toFixed(3)} < 1 (largura menor que o passo axial ${(pn / Math.sin(beta)).toFixed(2)} mm). Funciona, mas perde parte da suavidade da hélice.`);
  }
  const clearance1 = a - g1.ra - g2.rf; // folga de pé: topo da 1 até o pé da 2
  const clearance2 = a - g2.ra - g1.rf;
  if (Math.min(clearance1, clearance2) < -1e-9) {
    err('cdManual', `Colisão topo/pé: folga de pé ${Math.min(clearance1, clearance2).toFixed(3)} mm.`);
  }
  if (Math.abs(g1.b - g2.b) > 1e-9) {
    note('g1.width', `Larguras diferentes: a faixa de contato é a menor largura (${bMin} mm). As peças ficam centradas no mesmo plano médio.`);
  }

  const R2 = Math.PI - Math.PI / z2; // fase inicial da Eng. 2: vão voltado para o dente da Eng. 1 em θ = 0

  // ---------------------------------------------------------------- 6. varredura numérica de interferência
  let sweep = null;
  if (errors.length === 0) {
    sweep = sweepInterference(g1, g2, a, R2);
    const tolPen = 1e-4 * mn;
    if (sweep.maxPen > tolPen) {
      err('pair', `Interferência entre dentes detectada na simulação do engrenamento: penetração máxima ${sweep.maxPen.toFixed(4)} mm (em θ₁ = ${(sweep.worstTheta1 / DEG).toFixed(2)}°).`);
    }
  }

  const pair = {
    sweep,
    mn, an, beta, at, mt, betaB, pn, pt, pbt,
    alphaNDeg: input.alphaNDeg, betaDeg: input.betaDeg, atDeg: at / DEG, betaBDeg: betaB / DEG,
    a0, a, awt, awtDeg: awt / DEG, sumX, k, jn: input.jn, jt,
    ratio: z1 / z2, epsAlpha, epsBeta, epsGamma, clearance1, clearance2,
    R2,
  };
  return { ok: errors.length === 0, errors, warnings, notes, g1, g2, pair };
}

/**
 * Dimensões e dados do perfil de uma engrenagem (seção transversal, dente centrado em θ = 0).
 */
export function gearGeometry({ label, key, z, x, mn, an, beta, at, mt, k, jt, b, bore, sign, betaB }) {
  const d = z * mt;
  const r = d / 2;
  const rb = r * Math.cos(at);
  const ha = mn * (1 + x - k);
  const hf = mn * (1.25 - x);
  const ra = r + ha;
  const rf = r - hf;
  const st = mt * (Math.PI / 2 + 2 * x * Math.tan(an)) - jt / 2; // espessura transversal no primitivo
  const psiP = st / d; // meia espessura angular no primitivo
  const psiB = psiP + inv(at); // meia espessura angular na base
  const aA = Math.acos(rb / ra);
  const psiA = psiB - inv(aA); // meia espessura angular no topo
  const sat = 2 * ra * psiA;
  const betaA = Math.atan((Math.tan(beta) * ra) / r);
  const san = sat * Math.cos(betaA); // espessura normal no topo (aprox. usual)

  // pé: evolvente até a base e, abaixo dela, trecho radial + arredondamento tangente ao círculo de pé
  let rStart; // raio onde começa a evolvente
  let rootHalfAngle; // ângulo (a partir do centro do dente) onde o flanco toca o círculo de pé
  let rho = 0;
  let rc = 0;
  let thetaC = 0;
  let rt = 0;
  if (rf >= rb) {
    rStart = rf;
    rootHalfAngle = psiB - inv(Math.acos(rb / rf));
  } else {
    rStart = rb;
    const gap = Math.PI / z - psiB; // meio vão angular disponível no pé
    if (gap > 0) {
      const s = Math.sin(gap);
      const rhoMaxLine = (rb * rb - rf * rf) / (2 * rf); // tangência no trecho radial abaixo da base
      const rhoMaxGap = (rf * s) / (1 - s); // não ultrapassar o centro do vão
      rho = Math.min(0.38 * mn, rhoMaxLine, 0.999 * rhoMaxGap);
      if (rho < 0.01 * mn) rho = 0;
    }
    if (rho > 0) {
      rc = rf + rho;
      thetaC = psiB + Math.asin(rho / rc);
      rt = Math.sqrt(rc * rc - rho * rho);
      rootHalfAngle = thetaC;
    } else {
      rt = rf;
      rootHalfAngle = psiB;
    }
  }

  const xMin = 1 - (z * Math.sin(at) ** 2) / (2 * Math.cos(beta));
  const twistRad = beta > 0 ? (sign * b * Math.tan(beta)) / r : 0;
  const lead = beta > 0 ? (2 * Math.PI * r) / Math.tan(beta) : Infinity;

  return {
    label, key, z, x, b, bore, sign, hand: sign > 0 ? 'R' : 'L',
    mn, mt, d, r, rb, db: 2 * rb, ra, da: 2 * ra, rf, df: 2 * rf, ha, hf, k,
    st, psiP, psiB, psiA, sat, san, betaA, betaB,
    rStart, rootHalfAngle, rho, rc, thetaC, rt,
    xMin, twistRad, twistDeg: twistRad / DEG, lead,
  };
}
