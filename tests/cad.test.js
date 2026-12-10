// Testes dos sólidos OCCT e da exportação STEP (src/cad). Rodam em tests/index.html.
import { test, assert, near } from './harness.js';
import { computeDesign, DEFAULT_INPUT } from '../src/math/gear.js';
import { sectionArea, toothSegments, involutePoint, rot } from '../src/math/profile.js';
import { loadReplicad } from '../src/cad/occt.js';
import { buildGearSolid, placeGear2, exportStepText } from '../src/cad/gear-solid.js';
import { exportStep } from '../src/cad/cad-client.js';
import { registerBevelCad } from './bevel.test.js';

const clone = (o) => JSON.parse(JSON.stringify(o));
const make = (patch = {}) => {
  const i = clone(DEFAULT_INPUT);
  for (const [k, v] of Object.entries(patch)) {
    if (k === 'g1' || k === 'g2') Object.assign(i[k], v);
    else i[k] = v;
  }
  return i;
};

let R;
const box = (x0, y0, z0, x1, y1, z1) => R.makeBox([x0, y0, z0], [x1, y1, z1]);
const volIn = (solid, b) => {
  const s = solid.clone().intersect(b);
  try { return R.measureVolume(s); } catch { return 0; }
};

function isValid(shape) {
  const oc = R.getOC();
  const an = new oc.BRepCheck_Analyzer(shape.wrapped, true, false);
  const ok = an.IsValid();
  an.delete();
  return ok;
}

test('carrega OCCT/replicad', async () => {
  const t0 = performance.now();
  R = await loadReplicad();
  return `${Math.round(performance.now() - t0)} ms`;
});

test('convenções: torção positiva = anti-horária subindo em +Z; rotate() em graus', () => {
  const sk = R.draw([5, -1]).lineTo([10, -1]).lineTo([10, 1]).lineTo([5, 1]).close().sketchOnPlane('XY');
  const bar = sk.extrude(10, { twistAngle: 90 });
  const top = bar.clone().intersect(box(-20, -20, 9.9, 20, 20, 10.1));
  const c = top.boundingBox.center;
  assert(c[1] > 6 && Math.abs(c[0]) < 1, `topo em ${c.map((v) => v.toFixed(2))}`);
  const rb = R.makeBox([5, -1, 0], [10, 1, 1]).rotate(90, [0, 0, 0], [0, 0, 1]);
  near(rb.boundingBox.center[1], 7.5, 1e-6, 'rotate 90');
});

for (const [label, patch] of [
  ['padrão (z 40/18, β 20°, mn 1,5)', {}],
  ['reta β = 0', { betaDeg: 0 }],
  ['pinhão com deslocamento (z 12, x 0,4, β 30°)', { betaDeg: 30, g2: { z: 12, x: 0.4 } }],
  ['furo zero, hélice à esquerda', { hand1: 'L', g1: { bore: 0 } }],
]) {
  test(`sólido válido com volume exato — ${label}`, async () => {
    const d = computeDesign(make(patch));
    assert(d.ok, JSON.stringify(d.errors));
    const out = [];
    for (const g of [d.g1, d.g2]) {
      const t0 = performance.now();
      const s = await buildGearSolid(g);
      const ms = performance.now() - t0;
      assert(isValid(s), `${g.label}: BRepCheck inválido`);
      const expected = (sectionArea(g) - Math.PI * (g.bore / 2) ** 2) * g.b;
      const v = R.measureVolume(s);
      near(v / expected, 1, 1e-4, `${g.label} volume`);
      const [lo, hi] = s.boundingBox.bounds;
      near(hi[2] - lo[2], g.b, 1e-4, `${g.label} largura`);
      assert(hi[0] <= g.ra + 1e-3 && hi[0] > g.ra - 0.5 * g.mn, `${g.label} raio externo ${hi[0]} vs ra ${g.ra}`);
      out.push(`${g.label}: ${Math.round(ms)} ms, V = ${v.toFixed(1)} mm³`);
      s.delete();
    }
    return out.join('; ');
  });
}

test('fase: dente 0 no eixo +X no plano médio, e no topo girado de +φ/2 (mesma convenção da malha 3D)', async () => {
  // largura escolhida para a torção total ser meio passo (φ = π/z): no topo, o dente fica em +π/(2z)
  // e, se o sentido estivesse invertido, ali haveria um vão.
  const mt = 1.5 / Math.cos((20 * Math.PI) / 180);
  const bHalf = (Math.PI * mt) / (2 * Math.tan((20 * Math.PI) / 180));
  const d = computeDesign(make({ g1: { width: bHalf } }));
  const g = d.g1;
  near(g.twistRad, Math.PI / g.z, 1e-9, 'torção de meio passo');
  const s = await buildGearSolid(g);
  const probe = (ang, z) => {
    const r = g.ra - 0.3 * g.mn;
    const x = r * Math.cos(ang), y = r * Math.sin(ang);
    const h = 0.05 * g.mn;
    return volIn(s, box(x - h, y - h, z - h, x + h, y + h, z + h));
  };
  const zt = g.b / 2 - 0.1;
  const phiTop = (g.twistRad * zt) / g.b;
  assert(probe(0, 0) > 0, 'deveria haver material no centro do dente (plano médio)');
  assert(probe(Math.PI / g.z, 0) === 0, 'deveria ser vão em π/z (plano médio)');
  assert(probe(phiTop, zt) > 0, 'dente girado de +φ·z/b perto do topo');
  assert(probe(-phiTop, zt) === 0, 'no sentido oposto deveria haver vão (torção no sentido certo)');
});

test('flanco do sólido coincide com a hélice evolvente exata (desvio < 1 µm)', async () => {
  const d = computeDesign(make({ betaDeg: 30, g2: { z: 12, x: 0.4 } }));
  let worst = 0;
  for (const g of [d.g1, d.g2]) {
    const s = await buildGearSolid(g);
    const shell = R.makeCompound(s.faces);
    const flank = toothSegments(g).find((q) => q.type === 'inv');
    for (const k of [0, Math.floor(g.z / 2)]) {
      for (let i = 0; i <= 4; i++) {
        const t = flank.t0 + ((flank.t1 - flank.t0) * (0.05 + 0.9 * i / 4));
        for (const zf of [-0.45, 0, 0.3]) {
          const z = zf * g.b;
          const p = rot(rot(involutePoint(g, flank.side, t), (2 * Math.PI * k) / g.z), (g.twistRad * z) / g.b);
          const dist = R.measureDistanceBetween(R.makeVertex([p[0], p[1], z]), shell);
          worst = Math.max(worst, dist);
        }
      }
    }
    s.delete();
  }
  assert(worst < 1e-3, `desvio ${worst} mm`);
  return `desvio máximo ${(worst * 1000).toFixed(3)} µm`;
});

test('conjunto montado: sem interferência (intersecção ≈ 0); detecta hélice errada', async () => {
  const d = computeDesign(make({ jn: 0.05 }));
  assert(d.ok, JSON.stringify(d.errors));
  const s1 = await buildGearSolid(d.g1);
  const s2 = placeGear2(await buildGearSolid(d.g2), d.pair);
  const vInt = volIn(s1, s2);
  const v1 = R.measureVolume(s1);
  assert(vInt < 1e-6 * v1, `intersecção ${vInt} mm³`);
  // mesma hélice nas duas (errado) → deve colidir
  const wrong = { ...d.g2, twistRad: -d.g2.twistRad };
  const s2w = placeGear2(await buildGearSolid(wrong), d.pair);
  const vBad = volIn(s1, s2w);
  assert(vBad > 0.5, `com hélices iguais deveria colidir (obtido ${vBad} mm³)`);
  return `correto: ${vInt.toExponential(1)} mm³; hélices iguais: ${vBad.toFixed(2)} mm³`;
});

test('STEP: sólidos B-spline em mm, nomes, reimportação com o mesmo volume', async () => {
  const d = computeDesign(clone(DEFAULT_INPUT));
  const t0 = performance.now();
  const { text, volumes } = await exportStepText(d, 'pair');
  const ms = performance.now() - t0;
  assert(text.startsWith('ISO-10303-21;'), 'cabeçalho');
  assert(text.includes('B_SPLINE_SURFACE'), 'superfícies B-spline');
  assert(text.includes('MANIFOLD_SOLID_BREP'), 'sólido B-rep');
  assert(text.includes('.MILLI.'), 'unidade mm');
  assert(!/TRIANGULATED|TESSELLATED/.test(text), 'não pode ser malha');
  assert(text.includes('Engrenagem_1_principal') && text.includes('Engrenagem_2_secundaria'), 'nomes das peças');
  const back = await R.importSTEP(new Blob([text]));
  const vBack = R.measureVolume(back);
  near(vBack / (volumes[0] + volumes[1]), 1, 1e-6, 'volume reimportado');
  return `${(text.length / 1024).toFixed(0)} kB, ${Math.round(ms)} ms`;
});

test('worker CAD: exportação individual da Eng. 2', async () => {
  const d = computeDesign(clone(DEFAULT_INPUT));
  const r = await exportStep(d, 'g2');
  assert(r.text.includes('MANIFOLD_SOLID_BREP'), 'sólido');
  const expected = (sectionArea(d.g2) - Math.PI * (d.g2.bore / 2) ** 2) * d.g2.b;
  near(r.volumes[0] / expected, 1, 1e-4, 'volume');
  return `${Math.round(r.ms)} ms no worker`;
});

test('desempenho: engrenagem grande (z = 100, β = 25°)', async () => {
  const d = computeDesign(make({ mn: 1, betaDeg: 25, g1: { z: 100, bore: 10, width: 15 }, g2: { z: 25, width: 15 } }));
  assert(d.ok, JSON.stringify(d.errors));
  const t0 = performance.now();
  const s = await buildGearSolid(d.g1);
  const ms = performance.now() - t0;
  assert(isValid(s), 'válido');
  s.delete();
  return `${Math.round(ms)} ms`;
});

test('grava STEP em tests/output/ para conferência no FreeCAD (requer tools/serve.py)', async () => {
  const cases = [
    ['padrao', {}],
    ['pinhao_x04_beta30', { betaDeg: 30, hand1: 'L', g2: { z: 12, x: 0.4 } }],
  ];
  const saved = [];
  for (const [tag, patch] of cases) {
    const d = computeDesign(make(patch));
    assert(d.ok, JSON.stringify(d.errors));
    for (const which of ['g1', 'g2', 'pair']) {
      const { text, volumes } = await exportStepText(d, which);
      const base = `${tag}_${which}`;
      const names = which === 'pair' ? ['Engrenagem_1', 'Engrenagem_2'] : [which === 'g1' ? 'Engrenagem_1' : 'Engrenagem_2'];
      const meta = { volumes, names, zLength: which === 'pair' ? Math.max(d.g1.b, d.g2.b) : d[which].b };
      const r1 = await fetch(`./output/${base}.step`, { method: 'PUT', body: text });
      if (r1.status === 501 || r1.status === 405) return 'ignorado: servidor sem PUT (use python tools/serve.py)';
      assert(r1.ok, `PUT ${base}.step → ${r1.status}`);
      const r2 = await fetch(`./output/${base}.json`, { method: 'PUT', body: JSON.stringify(meta) });
      assert(r2.ok, `PUT ${base}.json → ${r2.status}`);
      saved.push(base);
    }
  }
  return `${saved.length} arquivos gravados`;
});

// ---- cônicas (90°)
registerBevelCad(() => R, isValid, volIn);
