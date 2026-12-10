// Testes dos cálculos geométricos (src/math). Rodam em tests/index.html.
import { test, assert, near } from './harness.js';
import { computeDesign, DEFAULT_INPUT, inv, invInverse, DEG } from '../src/math/gear.js';
import {
  toothSegments, segmentStart, segmentEnd, profilePolyline, polygonArea, sectionArea,
  halfAngleAt, penetration,
} from '../src/math/profile.js';
import { sweepInterference } from '../src/math/interference.js';

const clone = (o) => JSON.parse(JSON.stringify(o));
const make = (patch = {}) => {
  const i = clone(DEFAULT_INPUT);
  for (const [k, v] of Object.entries(patch)) {
    if (k === 'g1' || k === 'g2') Object.assign(i[k], v);
    else i[k] = v;
  }
  return i;
};
const hasErr = (r, frag) => r.errors.some((e) => e.msg.includes(frag));
const hasWarn = (r, frag) => r.warnings.some((e) => e.msg.includes(frag));

test('função evolvente e sua inversa', () => {
  for (const d of [5, 14.5, 20, 25, 30, 40]) near(invInverse(inv(d * DEG)), d * DEG, 1e-12, `α=${d}°`);
  near(inv(20 * DEG), 0.014904383867336, 1e-12, 'inv 20°');
});

test('engrenagem reta de referência (m=2, z=20, α=20°)', () => {
  const r = computeDesign(make({ mn: 2, betaDeg: 0, g1: { z: 20, bore: 0 }, g2: { z: 20, bore: 0 } }));
  assert(r.ok, JSON.stringify(r.errors));
  near(r.g1.d, 40, 1e-12, 'd');
  near(r.g1.da, 44, 1e-12, 'da');
  near(r.g1.df, 35, 1e-12, 'df');
  near(r.g1.db, 37.58770483143634, 1e-9, 'db');
  near(r.pair.a, 40, 1e-9, 'a');
  near(r.g1.st, Math.PI, 1e-12, 'espessura no primitivo = p/2');
});

test('helicoidal: módulo e ângulo de pressão transversais', () => {
  const r = computeDesign(make({ mn: 2, betaDeg: 20, g1: { z: 30 }, g2: { z: 18 } }));
  assert(r.ok, JSON.stringify(r.errors));
  near(r.pair.mt, 2 / Math.cos(20 * DEG), 1e-12, 'mt');
  near(r.pair.atDeg, 21.17283, 1e-4, 'αt');
  near(r.pair.a0, 51.0806, 1e-3, 'a0');
  near(r.pair.epsAlpha, 1.468, 2e-3, 'εα (valor conferido em Python)');
});

test('deslocamento de perfil x Δ distância entre centros (exemplo KHK: mn=3, β=30°, z=12/60)', () => {
  const auto = computeDesign(make({ mn: 3, betaDeg: 30, g1: { z: 60, x: 0, bore: 0, width: 30 }, g2: { z: 12, x: 0.09809, bore: 0, width: 30 } }));
  // (aqui a Eng. 1 tem 60 dentes e a 2 tem 12; Σx = 0,09809)
  assert(auto.g1 && auto.g2, 'cálculo não chegou ao fim: ' + JSON.stringify(auto.errors));
  near(auto.pair.atDeg, 22.79588, 1e-4, 'αt');
  near(auto.pair.a, 125.0, 2e-3, 'a com Σx = 0,09809');
  const man = computeDesign(make({ mn: 3, betaDeg: 30, cdMode: 'manual', cdManual: 125, g1: { z: 60, x: 0, bore: 0, width: 30 }, g2: { z: 12, bore: 0, width: 30 } }));
  assert(man.g2, JSON.stringify(man.errors));
  near(man.g2.x, 0.09809, 2e-4, 'x2 calculado da distância manual');
  return `a = ${auto.pair.a.toFixed(4)} mm, x₂ = ${man.g2.x.toFixed(5)}`;
});

test('z calculado a partir do diâmetro externo desejado', () => {
  const r = computeDesign(make({ g1: { zMode: 'da', daTarget: 67 } }));
  assert(r.g1, JSON.stringify(r.errors));
  // mn=1,5 β=20°: z = round((67 − 3)·cos20°/1,5) = round(40,09) = 40
  assert(r.g1.z === 40, `z = ${r.g1.z}`);
  assert(r.notes.some((n) => n.msg.includes('da real')), 'deve informar o da real');
});

test('padrão (DEFAULT_INPUT) é válido, sem interferência', () => {
  const r = computeDesign(clone(DEFAULT_INPUT));
  assert(r.ok, JSON.stringify(r.errors));
  assert(r.pair.sweep.maxPen < 1e-6, `penetração ${r.pair.sweep.maxPen}`);
  return `a = ${r.pair.a.toFixed(3)} mm, εα = ${r.pair.epsAlpha.toFixed(3)}, εβ = ${r.pair.epsBeta.toFixed(3)}`;
});

test('sentidos de hélice sempre opostos; torção = b·tanβ/r', () => {
  const r = computeDesign(make({ hand1: 'L' }));
  assert(r.g1.hand === 'L' && r.g2.hand === 'R', 'sentidos');
  near(r.g1.twistRad, (-12 * Math.tan(20 * DEG)) / r.g1.r, 1e-12, 'torção 1');
  assert(r.g2.twistRad > 0, 'torção 2 com sinal oposto');
  // mesma velocidade tangencial do flanco no primitivo: r1·φ1 = −r2·φ2 (larguras iguais)
  near(r.g1.r * r.g1.twistRad, -r.g2.r * r.g2.twistRad, 1e-12, 'compatibilidade das hélices');
});

test('consistência das entradas: valores inválidos geram erro (sem geometria)', () => {
  assert(hasErr(computeDesign(make({ mn: -1 })), 'Módulo'), 'mn negativo');
  assert(hasErr(computeDesign(make({ g1: { z: 7.5 } })), 'inteiro'), 'z não inteiro');
  assert(hasErr(computeDesign(make({ betaDeg: 60 })), 'hélice'), 'β > 45');
  assert(hasErr(computeDesign(make({ g2: { width: 0 } })), 'largura'), 'b = 0');
  const r = computeDesign(make({ mn: NaN }));
  assert(!r.ok && !r.g1, 'não deve calcular geometria');
});

test('furo grande demais → erro; aro fino → aviso', () => {
  assert(hasErr(computeDesign(make({ g2: { bore: 30 } })), 'furo'), 'furo > df');
  assert(hasWarn(computeDesign(make({ g2: { bore: 20 } })), 'aro'), 'aro fino (df₂ = 24,98 mm → aro 2,49 mm < 2·mn)');
});

test('dente pontiagudo (x alto) → erro', () => {
  const r = computeDesign(make({ g2: { z: 10, x: 1.2 } }));
  assert(hasErr(r, 'pontiagudo'), JSON.stringify(r.errors));
});

test('poucos dentes sem deslocamento → aviso de rebaixamento e interferência detectada', () => {
  const r = computeDesign(make({ betaDeg: 0, g2: { z: 8, x: 0 }, g1: { z: 40 } }));
  assert(hasWarn(r, 'rebaixamento'), 'aviso de undercut');
  assert(hasErr(r, 'Interferência'), 'interferência evolvente: ' + JSON.stringify(r.errors));
});

test('distância manual menor que a mínima geométrica → erro', () => {
  const r = computeDesign(make({ cdMode: 'manual', cdManual: 30 }));
  assert(hasErr(r, 'pequena demais'), JSON.stringify(r.errors));
});

test('distância manual maior → deslocamento positivo, folga de pé mantida (0,25·mn)', () => {
  const base = computeDesign(clone(DEFAULT_INPUT));
  const r = computeDesign(make({ cdMode: 'manual', cdManual: base.pair.a + 0.6 }));
  assert(r.ok, JSON.stringify(r.errors));
  assert(r.g2.x > 0, 'x2 > 0');
  near(r.pair.clearance1, 0.25 * 1.5, 1e-9, 'folga de pé 1');
  near(r.pair.clearance2, 0.25 * 1.5, 1e-9, 'folga de pé 2');
  assert(r.pair.sweep.maxPen < 1e-6, 'sem interferência');
  return `x₂ = ${r.g2.x.toFixed(4)}, k = ${r.pair.k.toFixed(4)}`;
});

test('contorno do dente é contínuo e fechado', () => {
  for (const patch of [{}, { g1: { z: 80 } }, { g2: { z: 12, x: 0.4 } }, { betaDeg: 0 }]) {
    const r = computeDesign(make(patch));
    for (const g of [r.g1, r.g2]) {
      const segs = toothSegments(g);
      for (let i = 0; i < segs.length - 1; i++) {
        const e = segmentEnd(g, segs[i]);
        const s = segmentStart(g, segs[i + 1]);
        near(Math.hypot(e[0] - s[0], e[1] - s[1]), 0, 1e-9, `junta ${i} (${JSON.stringify(patch)})`);
      }
      // último ponto do dente = primeiro ponto do dente seguinte
      const a = (2 * Math.PI) / g.z;
      const last = segmentEnd(g, segs[segs.length - 1]);
      const first = segmentStart(g, segs[0]);
      const fr = [Math.cos(a) * first[0] - Math.sin(a) * first[1], Math.sin(a) * first[0] + Math.cos(a) * first[1]];
      near(Math.hypot(last[0] - fr[0], last[1] - fr[1]), 0, 1e-9, 'fechamento entre dentes');
    }
  }
});

test('área exata da seção ≈ área da polilinha densa', () => {
  const r = computeDesign(clone(DEFAULT_INPUT));
  for (const g of [r.g1, r.g2]) {
    const exact = sectionArea(g);
    const poly = polygonArea(profilePolyline(g, { invPoints: 200, arcStep: 0.002 }));
    near(poly / exact, 1, 2e-5, g.label);
  }
});

test('halfAngleAt coincide com o contorno amostrado', () => {
  const r = computeDesign(make({ g2: { z: 14, x: 0.2 } }));
  for (const g of [r.g1, r.g2]) {
    for (const s of toothSegments(g)) {
      if (s.tag === 'root' || s.tag === 'tip') continue;
      for (let i = 0; i <= 10; i++) {
        let p;
        if (s.type === 'arc') { const a = s.a0 + ((s.a1 - s.a0) * i) / 10; p = [s.c[0] + s.r * Math.cos(a), s.c[1] + s.r * Math.sin(a)]; }
        else if (s.type === 'line') p = [s.p0[0] + ((s.p1[0] - s.p0[0]) * i) / 10, s.p0[1] + ((s.p1[1] - s.p0[1]) * i) / 10];
        else { const t = s.t0 + ((s.t1 - s.t0) * i) / 10; p = [g.rb * Math.sqrt(1 + t * t) * Math.cos(s.side * (g.psiB - (t - Math.atan(t)))), g.rb * Math.sqrt(1 + t * t) * Math.sin(s.side * (g.psiB - (t - Math.atan(t))))]; }
        const rr = Math.hypot(p[0], p[1]);
        if (rr <= g.rf + 1e-9 || rr >= g.ra - 1e-9) continue;
        near(Math.abs(Math.atan2(p[1], p[0])), halfAngleAt(g, rr), 1e-9, `${g.label} ${s.tag}`);
      }
    }
  }
});

test('varredura detecta interferência quando a distância é reduzida à força', () => {
  const r = computeDesign(clone(DEFAULT_INPUT));
  const ok = sweepInterference(r.g1, r.g2, r.pair.a, r.pair.R2);
  const bad = sweepInterference(r.g1, r.g2, r.pair.a - 0.2, r.pair.R2);
  const wrongPhase = sweepInterference(r.g1, r.g2, r.pair.a, r.pair.R2 + Math.PI / r.g2.z);
  assert(ok.maxPen < 1e-6, `ok: ${ok.maxPen}`);
  assert(bad.maxPen > 0.01, `distância reduzida: ${bad.maxPen}`);
  assert(wrongPhase.maxPen > 0.1, `fase errada: ${wrongPhase.maxPen}`);
  return `ok ${ok.maxPen.toExponential(1)} mm; a−0,2 → ${bad.maxPen.toFixed(3)} mm; fase errada → ${wrongPhase.maxPen.toFixed(3)} mm`;
});

test('folga normal jn afina os dentes e cria folga real', () => {
  const r = computeDesign(make({ jn: 0.1 }));
  assert(r.ok, JSON.stringify(r.errors));
  // com folga, girar a Eng. 2 levemente (dentro da folga) não pode gerar penetração
  const dth = (0.4 * r.pair.jt) / 2 / r.g2.r;
  const s = sweepInterference(r.g1, r.g2, r.pair.a, r.pair.R2 + dth);
  assert(s.maxPen < 1e-6, `penetração ${s.maxPen}`);
  const p = penetration(r.g1, [r.g1.r, 0]);
  assert(p > 0, 'ponto no primitivo dentro do dente');
});

test('desempenho: cálculo completo (com varredura) < 150 ms para z = 120/40', () => {
  const t0 = performance.now();
  const r = computeDesign(make({ mn: 1, g1: { z: 120, bore: 10 }, g2: { z: 40 } }));
  const dt = performance.now() - t0;
  assert(r.ok, JSON.stringify(r.errors));
  assert(dt < 150, `${dt.toFixed(0)} ms`);
  return `${dt.toFixed(0)} ms`;
});
