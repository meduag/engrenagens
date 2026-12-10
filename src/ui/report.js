// @ts-check
/** Painel de resultados: mensagens de validação e tabela de parâmetros calculados. */

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const f = (v, n = 3) => (Number.isFinite(v) ? v.toFixed(n) : '∞');

export function renderMessages(el, design) {
  const items = [];
  for (const e of design.errors) items.push(`<div class="msg err">✘ ${esc(e.msg)}</div>`);
  for (const w of design.warnings) items.push(`<div class="msg warn">⚠ ${esc(w.msg)}</div>`);
  if (design.ok) {
    const pen = f(design.pair.sweep.maxPen * 1000, 3);
    items.unshift(design.pair.type === 'bevel'
      ? `<div class="msg ok">✔ Par cônico compatível: mesmo módulo e α, cones primitivos com ápice comum (Σ = 90°), sem interferência na varredura do engrenamento (penetração máx. ${pen} µm).</div>`
      : `<div class="msg ok">✔ Par geometricamente compatível: mesmos mₙ, αₙ e β, hélices opostas, sem interferência na varredura do engrenamento (penetração máx. ${pen} µm).</div>`);
  }
  for (const n of design.notes) items.push(`<div class="msg note">ℹ ${esc(n.msg)}</div>`);
  el.innerHTML = items.join('');
}

export function renderTable(el, design) {
  if (!design.g1 || !design.pair) {
    el.innerHTML = '<p class="muted">Sem valores: corrija os erros de entrada.</p>';
    return;
  }
  const { g1, g2, pair } = design;
  if (pair.type === 'bevel') return renderBevelTable(el, design);
  const pairRows = [
    ['Módulo normal mₙ', `${f(pair.mn, 4)} mm`],
    ['Módulo transversal mₜ', `${f(pair.mt, 4)} mm`],
    ['Ângulo de pressão αₙ / αₜ', `${f(pair.alphaNDeg, 2)}° / ${f(pair.atDeg, 4)}°`],
    ['Ângulo de operação αwₜ', `${f(pair.awtDeg, 4)}°`],
    ['Ângulo de hélice β / base β_b', `${f(pair.betaDeg, 2)}° / ${f(pair.betaBDeg, 4)}°`],
    ['Distância de referência a₀', `${f(pair.a0, 4)} mm`],
    ['Distância entre centros a', `<b>${f(pair.a, 4)} mm</b>`],
    ['Soma dos deslocamentos Σx', f(pair.sumX, 4)],
    ['Encurtamento do adendo k·mₙ', `${f(pair.k * pair.mn, 4)} mm`],
    ['Relação de transmissão i = z₁/z₂', `${f(pair.ratio, 4)} : 1`],
    ['Razão de contato εα / εβ / εγ', `${f(pair.epsAlpha, 3)} / ${f(pair.epsBeta, 3)} / ${f(pair.epsGamma, 3)}`],
    ['Folga de pé (1→2 / 2→1)', `${f(pair.clearance1, 3)} / ${f(pair.clearance2, 3)} mm`],
    ['Folga normal de projeto jₙ', `${f(pair.jn, 3)} mm`],
  ];
  const gearRows = [
    ['Número de dentes z', (g) => g.z, 0],
    ['Sentido da hélice', (g) => (g.hand === 'R' ? 'direita' : 'esquerda')],
    ['Deslocamento de perfil x', (g) => f(g.x, 4)],
    ['Diâmetro primitivo d', (g) => f(g.d, 3)],
    ['Diâmetro externo dₐ', (g) => `<b>${f(g.da, 3)}</b>`],
    ['Diâmetro de pé d_f', (g) => f(g.df, 3)],
    ['Diâmetro de base d_b', (g) => f(g.db, 3)],
    ['Adendo hₐ / dedendo h_f', (g) => `${f(g.ha, 3)} / ${f(g.hf, 3)}`],
    ['Espessura normal no topo', (g) => f(g.san, 3)],
    ['x mínimo (sem rebaixamento)', (g) => f(g.xMin, 3)],
    ['Raio de arredondamento do pé', (g) => (g.rho > 0 ? f(g.rho, 3) : '— (canto)')],
    ['Largura b', (g) => f(g.b, 2)],
    ['Furo / aro abaixo do pé', (g) => `${f(g.bore, 2)} / ${f((g.df - g.bore) / 2, 2)}`],
    ['Torção total da hélice', (g) => `${f(g.twistDeg, 3)}°`],
    ['Passo da hélice (avanço)', (g) => f(g.lead, 2)],
  ];
  el.innerHTML = `
    <table class="calc">
      <tbody>
        <tr class="sec"><td colspan="2">Par</td></tr>
        ${pairRows.map(([k, v]) => `<tr><td>${k}</td><td>${v}</td></tr>`).join('')}
      </tbody>
    </table>
    <table class="calc">
      <thead><tr><th>Por engrenagem (mm)</th><th class="c1">Eng. 1</th><th class="c2">Eng. 2</th></tr></thead>
      <tbody>
        ${gearRows.map(([k, fn]) => `<tr><td>${k}</td><td>${fn(g1)}</td><td>${fn(g2)}</td></tr>`).join('')}
      </tbody>
    </table>`;
}

const deg = (r, n = 3) => `${f((r * 180) / Math.PI, n)}°`;

function renderBevelTable(el, { g1, g2, pair }) {
  const pairRows = [
    ['Módulo externo m', `${f(pair.m, 4)} mm`],
    ['Ângulo de pressão α', `${f(pair.alphaNDeg, 2)}°`],
    ['Ângulo entre eixos Σ', '90°'],
    ['Ângulos primitivos δ₁ / δ₂', `${deg(pair.delta1)} / ${deg(pair.delta2)}`],
    ['Geratriz externa Re', `<b>${f(pair.Re, 4)} mm</b>`],
    ['Geratriz interna Ri = Re − b', `${f(pair.Ri, 4)} mm`],
    ['Largura b (b/Re)', `${f(pair.b, 2)} mm (${f(pair.b / pair.Re, 3)})`],
    ['Relação de transmissão i = z₁/z₂', `${f(pair.ratio, 4)} : 1`],
    ['Nº de dentes virtual zᵥ₁ / zᵥ₂', `${f(pair.zv1, 2)} / ${f(pair.zv2, 2)}`],
    ['Razão de contato εα (virtual)', f(pair.epsAlpha, 3)],
    ['Folga normal de projeto jₙ', `${f(pair.jn, 3)} mm`],
  ];
  const gearRows = [
    ['Número de dentes z', (g) => g.z],
    ['Deslocamento de perfil x', (g) => f(g.x, 4)],
    ['Diâmetro primitivo d (externo)', (g) => f(g.d, 3)],
    ['Diâmetro externo dₐ (calcanhar)', (g) => `<b>${f(g.da, 3)}</b>`],
    ['Diâm. de pé d_f externo / interno', (g) => `${f(g.df, 2)} / ${f(g.dfi, 2)}`],
    ['Adendo hₐ / dedendo h_f', (g) => `${f(g.ha, 3)} / ${f(g.hf, 3)}`],
    ['Ângulos θₐ / θ_f', (g) => `${deg(g.thetaA)} / ${deg(g.thetaF)}`],
    ['Cone de topo δₐ / de pé δ_f', (g) => `${deg(g.deltaA)} / ${deg(g.deltaF)}`],
    ['Cone de base δ_b', (g) => deg(g.deltaB)],
    ['Espessura no topo (calcanhar)', (g) => f(g.tipThk, 3)],
    ['x mínimo (sem rebaixamento)', (g) => f(g.xMin, 3)],
    ['Distância ápice → face frontal / traseira', (g) => `${f(g.zFront, 2)} / ${f(g.zBack, 2)}`],
    ['Furo', (g) => f(g.bore, 2)],
    ['Cubo (comprimento × diâmetro)', (g) => (g.hubLength > 0 ? `${f(g.hubLength, 1)} × ${f(g.hubDiameter, 1)}` : '—')],
  ];
  el.innerHTML = `
    <table class="calc">
      <tbody>
        <tr class="sec"><td colspan="2">Par cônico</td></tr>
        ${pairRows.map(([k, v]) => `<tr><td>${k}</td><td>${v}</td></tr>`).join('')}
      </tbody>
    </table>
    <table class="calc">
      <thead><tr><th>Por engrenagem (mm)</th><th class="c1">Eng. 1</th><th class="c2">Eng. 2</th></tr></thead>
      <tbody>
        ${gearRows.map(([k, fn]) => `<tr><td>${k}</td><td>${fn(g1)}</td><td>${fn(g2)}</td></tr>`).join('')}
      </tbody>
    </table>`;
}
