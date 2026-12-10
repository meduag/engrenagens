// Testes das engrenagens cônicas retas a 90° (cálculos em src/math/bevel.js; sólidos em
// src/cad/bevel-solid.js). Os testes CAD só são registrados com withCad = true.
import { test, assert, near } from './harness.js';
import { computeDesign, DEFAULT_INPUT, BEVEL_PRESET } from '../src/math/design.js';
import { sphEta, dirOf, sphHalfAngle, sweepBevel, bevelOutline } from '../src/math/bevel.js';

const DEG = Math.PI / 180;
const clone = (o) => JSON.parse(JSON.stringify(o));
/** Entrada cônica: preset + alterações. */
export const makeBevel = (patch = {}) => {
  const base = clone(DEFAULT_INPUT);
  const p = clone(BEVEL_PRESET);
  const i = { ...base, ...p, type: 'bevel', g1: { ...base.g1, ...p.g1 }, g2: { ...base.g2, ...p.g2 } };
  for (const [k, v] of Object.entries(patch)) {
    if (k === 'g1' || k === 'g2') Object.assign(i[k], v);
    else i[k] = v;
  }
  return i;
};
const hasErr = (r, frag) => r.errors.some((e) => e.msg.includes(frag));
const hasWarn = (r, frag) => r.warnings.some((e) => e.msg.includes(frag));

/**
 * Volume exato (integração numérica independente do OCCT):
 *  dentes  = z · ∫ 2·h(σ)·sinσ·(Re³ − Ri³)/(3·cos³(σ−δ)) dσ, σ de δf a δa, h = meia-largura angular
 *  corpo   = revolução do polígono (0,zF)–Ptr–Phr–(0,zB) abaixo do cone de pé (Pappus)
 *  − furo  = π·rb²·(zB − zF)   (sem cubo)
 */
export function bevelVolume(g) {
  const half = Math.PI / g.z;
  const f = (s) => {
    const h = Math.min(half, Math.max(0, sphHalfAngle(g, s)));
    return (2 * h * Math.sin(s) * (g.Re ** 3 - g.Ri ** 3)) / (3 * Math.cos(s - g.delta) ** 3);
  };
  const simpson = (a, b, n = 2000) => {
    if (b <= a) return 0;
    const hh = (b - a) / n;
    let acc = f(a) + f(b);
    for (let i = 1; i < n; i++) acc += (i % 2 ? 4 : 2) * f(a + i * hh);
    return (acc * hh) / 3;
  };
  const cut = Math.min(Math.max(g.sigmaStart, g.deltaF), g.deltaA);
  const teeth = g.z * (simpson(g.deltaF, cut) + simpson(cut, g.deltaA));
  const poly = [[0, g.zFront], g.Ptr, g.Phr, [0, g.zBack]];
  let A = 0, Mr = 0;
  for (let i = 0; i < poly.length; i++) {
    const [r0, z0] = poly[i];
    const [r1, z1] = poly[(i + 1) % poly.length];
    const c = r0 * z1 - r1 * z0;
    A += c / 2;
    Mr += ((r0 + r1) * c) / 6;
  }
  const body = 2 * Math.PI * Math.abs(Mr);
  const bore = Math.PI * (g.bore / 2) ** 2 * (g.zBack - g.zFront);
  return teeth + body - bore;
}

test('cônica: referência m = 3, z = 40/20 → δ₁ = 63,435°, Re = 67,082 mm', () => {
  const r = computeDesign(makeBevel({ mn: 3, g1: { z: 40, width: 20, bore: 10 }, g2: { z: 20, x: 0.2, bore: 8, hubLength: 0 } }));
  assert(r.ok, JSON.stringify(r.errors));
  near(r.pair.delta1 / DEG, Math.atan(2) / DEG, 1e-9, 'δ1');
  near(r.pair.delta2 / DEG, 90 - Math.atan(2) / DEG, 1e-9, 'δ2');
  near(r.pair.Re, Math.hypot(120, 60) / 2, 1e-9, 'Re');
  near(r.g1.d, 120, 1e-12, 'd1');
  near(r.g2.da, 60 + 2 * 3 * 1.2 * Math.cos(r.pair.delta2), 1e-9, 'da2');
  near(r.pair.ratio, 2, 1e-12, 'i');
  return `δ₁ = ${(r.pair.delta1 / DEG).toFixed(3)}°, Re = ${r.pair.Re.toFixed(3)}`;
});

test('cônica: evolvente esférica — passo de base no cone de base e espessura no primitivo', () => {
  const r = computeDesign(makeBevel());
  const g = r.g1;
  assert(sphEta(g, g.deltaB) === 0, 'η(δb) = 0');
  // propriedade da evolvente esférica: a distância angular do ponto até a origem no grande círculo
  // tangente ao cone de base é igual ao arco rolado (ψ/sinδb·sinδb = ψ). Conferimos numericamente.
  for (const s of [g.deltaB + 0.01, g.delta, g.deltaA]) {
    const eta = sphEta(g, s);
    const psi = Math.acos(Math.cos(s) / Math.cos(g.deltaB));
    const phi = psi / Math.sin(g.deltaB);
    const p = dirOf(s, eta);
    // ponto de tangência T no cone de base, azimute phi; p deve estar a ψ de T e no plano tangente
    const T = dirOf(g.deltaB, phi);
    near(Math.acos(p[0] * T[0] + p[1] * T[1] + p[2] * T[2]), psi, 1e-9, `arco ψ em σ=${(s / DEG).toFixed(2)}°`);
  }
  // meia espessura no primitivo = (π/2 + 2x·tanα)/z em ângulo de cone... (medida no calcanhar)
  const sPitch = (Math.PI / 2 + 2 * g.x * Math.tan(g.alpha)) * g.m;
  near(2 * sphHalfAngle(g, g.delta) * g.Re * Math.sin(g.delta), sPitch, 0.02 * g.m, 'espessura primitiva');
});

test('cônica: preset é válido e sem interferência na varredura esférica', () => {
  const r = computeDesign(makeBevel());
  assert(r.ok, JSON.stringify(r.errors));
  assert(r.pair.sweep.maxPen < 1e-6, `pen ${r.pair.sweep.maxPen}`);
  assert(r.pair.epsAlpha > 1.2, `εα ${r.pair.epsAlpha}`);
  return `εα = ${r.pair.epsAlpha.toFixed(3)}, δ₁ = ${(r.pair.delta1 / DEG).toFixed(3)}°`;
});

test('cônica: varredura detecta fase errada e dente engrossado', () => {
  const r = computeDesign(makeBevel());
  const bad = sweepBevel(r.g1, r.g2, r.pair.R2 + Math.PI / r.g2.z, 60);
  assert(bad.maxPen > 0.1, `fase errada: ${bad.maxPen}`);
  const thick = { ...r.g2, tauB: r.g2.tauB + 0.02 };
  const b2 = sweepBevel(r.g1, thick, r.pair.R2, 60);
  assert(b2.maxPen > 0.05, `engrossado: ${b2.maxPen}`);
  return `fase errada ${bad.maxPen.toFixed(3)} mm, engrossado ${b2.maxPen.toFixed(3)} mm`;
});

test('cônica: validações (largura, x, topo, furo, cubo, rebaixamento, entradas)', () => {
  const pre = computeDesign(makeBevel());
  assert(hasErr(computeDesign(makeBevel({ g1: { width: pre.pair.Re * 0.55 } })), 'metade da geratriz'), 'b ≥ Re/2');
  assert(hasWarn(computeDesign(makeBevel({ g1: { width: pre.pair.Re * 0.4 } })), 'Re/3'), 'b > Re/3');
  assert(hasErr(computeDesign(makeBevel({ g2: { x: 1.2 } })), 'entre -0.8 e 0.8'), 'x fora da faixa');
  assert(hasWarn(computeDesign(makeBevel({ g2: { x: 0.8 } })), 'espessura no topo'), 'topo fino');
  assert(hasErr(computeDesign(makeBevel({ g2: { bore: 14 } })), 'grande demais'), 'furo');
  assert(hasErr(computeDesign(makeBevel({ g2: { hubDiameter: 30 } })), 'cubo'), 'cubo grande');
  assert(hasWarn(computeDesign(makeBevel({ g2: { x: 0, z: 12 } })), 'rebaixamento'), 'rebaixamento');
  const bad = computeDesign(makeBevel({ mn: -1 }));
  assert(!bad.ok && !bad.g1, 'entrada inválida sem geometria');
});

test('cônica: contorno fechado e contínuo', () => {
  const r = computeDesign(makeBevel());
  for (const g of [r.g1, r.g2]) {
    const pts = bevelOutline(g, { invPoints: 20, arcStep: DEG });
    let worst = 0;
    for (let i = 0; i < pts.length; i++) {
      const a = dirOf(...pts[i]);
      const b = dirOf(...pts[(i + 1) % pts.length]);
      worst = Math.max(worst, Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]));
    }
    assert(worst < 2 * DEG, `salto ${worst}`);
  }
});

/** Testes CAD (OCCT) — registrados só quando a página roda os testes CAD. */
export function registerBevelCad(getR, isValid, volIn) {
  let modP;
  const mod = () => (modP ??= import('../src/cad/bevel-solid.js'));
  const gs = () => import('../src/cad/gear-solid.js');

  for (const [label, patch] of [
    ['preset (z 30/15, x₂ 0,3, cubo na Eng. 2)', { g2: { hubLength: 0 } }],
    ['1:1 (z 20/20, x 0)', { g1: { z: 20, bore: 6 }, g2: { z: 20, x: 0, bore: 6, hubLength: 0 } }],
    ['pinhão z 12, x₂ 0,45, m 2', { mn: 2, g1: { z: 36, width: 10, bore: 10 }, g2: { z: 12, x: 0.45, bore: 6, hubLength: 0 } }],
  ]) {
    test(`cônica: sólido válido com volume exato — ${label}`, async () => {
      const R = getR();
      const d = computeDesign(makeBevel(patch));
      assert(d.ok, JSON.stringify(d.errors));
      const out = [];
      for (const g of [d.g1, d.g2]) {
        const t0 = performance.now();
        const s = await (await mod()).buildBevelSolid(g);
        const ms = performance.now() - t0;
        assert(isValid(s), `${g.label}: sólido inválido`);
        const oc = R.getOC();
        let tol = 0;
        for (const e of s.edges) tol = Math.max(tol, oc.BRep_Tool.MaxTolerance(e.wrapped, oc.TopAbs_ShapeEnum.TopAbs_EDGE));
        assert(tol < 5e-3, `${g.label}: tolerância de aresta ${tol} mm`);
        const v = R.measureVolume(s);
        const exp = bevelVolume(g);
        near(v / exp, 1, 2e-4, `${g.label} volume`);
        out.push(`${g.label} ${v.toFixed(1)} mm³, tol. ${(tol * 1000).toFixed(2)} µm (${Math.round(ms)} ms)`);
        s.delete();
      }
      return out.join('; ');
    });
  }

  test('cônica: cubo adiciona exatamente o cilindro esperado', async () => {
    const R = getR();
    const d0 = computeDesign(makeBevel({ g2: { hubLength: 0 } }));
    const d1 = computeDesign(makeBevel({ g2: { hubLength: 6, hubDiameter: 10 } }));
    assert(d1.ok, JSON.stringify(d1.errors));
    const v0 = R.measureVolume(await (await mod()).buildBevelSolid(d0.g2));
    const v1 = R.measureVolume(await (await mod()).buildBevelSolid(d1.g2));
    // measureVolume tem precisão relativa ~1e-5 → tolerância proporcional à peça
    near(v1 - v0, Math.PI * (25 - (d1.g2.bore / 2) ** 2) * 6, 2e-5 * v1, 'volume do cubo');
  });

  test('cônica: flanco do sólido coincide com a evolvente esférica exata (desvio < 1 µm)', async () => {
    const R = getR();
    const d = computeDesign(makeBevel());
    let worst = 0;
    for (const g of [d.g1, d.g2]) {
      const s = await (await mod()).buildBevelSolid(g);
      const shell = R.makeCompound(s.faces);
      const s0 = Math.max(g.sigmaStart, g.deltaF);
      for (const k of [0, Math.floor(g.z / 2)]) {
        for (let i = 0; i <= 4; i++) {
          const sg = s0 + (g.deltaA - s0) * (0.05 + (0.9 * i) / 4);
          for (const side of [-1, 1]) {
            const A = side * (g.tauB - sphEta(g, sg)) + (2 * Math.PI * k) / g.z;
            for (const f of [0.05, 0.5, 0.95]) {
              const Rs = g.Ri + f * (g.Re - g.Ri);
              const t = Rs / Math.cos(sg - g.delta);
              const p = dirOf(sg, A).map((c) => c * t);
              worst = Math.max(worst, R.measureDistanceBetween(R.makeVertex(p), shell));
            }
          }
        }
      }
      s.delete();
    }
    assert(worst < 1e-3, `desvio ${worst} mm`);
    return `desvio máximo ${(worst * 1000).toFixed(3)} µm`;
  });

  test('cônica: conjunto montado sem interferência; detecta fase errada', async () => {
    const R = getR();
    const { buildAnySolid, placeAnyGear2 } = await gs();
    const d = computeDesign(makeBevel({ jn: 0.05 }));
    assert(d.ok, JSON.stringify(d.errors));
    const s1 = await buildAnySolid(d.g1);
    const s2 = await buildAnySolid(d.g2);
    const vInt = volIn(s1, placeAnyGear2(s2.clone(), d.pair));
    assert(vInt < 1e-6 * R.measureVolume(s1), `intersecção ${vInt} mm³`);
    const vBad = volIn(s1, placeAnyGear2(s2.clone(), d.pair, Math.PI / d.g2.z));
    assert(vBad > 0.5, `fase errada deveria colidir (${vBad} mm³)`);
    // os dois eixos: Eng. 1 em Z, Eng. 2 em X (caixa da Eng. 2 montada em X > 0)
    const bb = placeAnyGear2(s2.clone(), d.pair).boundingBox.bounds;
    assert(bb[0][0] > 0 && Math.abs(bb[0][1] + bb[1][1]) < 1e-3 && Math.abs(bb[0][2] + bb[1][2]) < 2 * d.g2.ra, 'Eng. 2 no eixo X');
    return `correto: ${vInt.toExponential(1)} mm³; fase errada: ${vBad.toFixed(2)} mm³`;
  });

  test('cônica: STEP do conjunto pelo worker, reimportação com o mesmo volume', async () => {
    const R = getR();
    const { exportStep } = await import('../src/cad/cad-client.js');
    const d = computeDesign(makeBevel());
    const r = await exportStep(d, 'pair');
    assert(r.text.includes('B_SPLINE_SURFACE'), 'B-spline');
    assert(r.text.includes('conica_z30') && r.text.includes('conica_z15'), 'nomes');
    const back = await R.importSTEP(new Blob([r.text]));
    // as curvas de interseção flanco × cones traseiro/frontal são aproximadas pelo OCCT
    // (tolerância de aresta de alguns µm) → o volume relido pode variar ~1e-5
    near(R.measureVolume(back) / (r.volumes[0] + r.volumes[1]), 1, 5e-5, 'volume reimportado');
    return `${(r.text.length / 1024).toFixed(0)} kB, ${Math.round(r.ms)} ms no worker`;
  });

  test('cônica: grava STEP em tests/output/ para o FreeCAD', async () => {
    const { exportStepText } = await gs();
    const saved = [];
    for (const [tag, patch] of [
      ['conica_preset', {}],
      ['conica_1para1', { g1: { z: 20, bore: 6, hubLength: 8, hubDiameter: 12 }, g2: { z: 20, x: 0, bore: 6, hubLength: 8, hubDiameter: 12 } }],
    ]) {
      const d = computeDesign(makeBevel(patch));
      assert(d.ok, `${tag}: ${JSON.stringify(d.errors)}`);
      for (const which of ['g1', 'g2', 'pair']) {
        const { text, volumes } = await exportStepText(d, which);
        const base = `${tag}_${which}`;
        const names = which === 'pair' ? ['Engrenagem_1', 'Engrenagem_2'] : [which === 'g1' ? 'Engrenagem_1' : 'Engrenagem_2'];
        const r1 = await fetch(`./output/${base}.step`, { method: 'PUT', body: text });
        if (r1.status === 501 || r1.status === 405) return 'ignorado: servidor sem PUT';
        assert(r1.ok, `PUT ${base}.step → ${r1.status}`);
        const r2 = await fetch(`./output/${base}.json`, { method: 'PUT', body: JSON.stringify({ volumes, names }) });
        assert(r2.ok, `PUT ${base}.json`);
        saved.push(base);
      }
    }
    return `${saved.length} arquivos gravados`;
  });
}
