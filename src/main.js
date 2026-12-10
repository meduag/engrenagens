// @ts-check
/**
 * Ligação entre interface, cálculos, visualização e exportação.
 *
 *   formulário ──► computeDesign (src/math) ──► relatório (src/ui/report)
 *                                    │
 *                                    ├──► Viewer (src/view, Three.js)  — só se o par for válido
 *                                    └──► exportStep (src/cad, OCCT em Web Worker) — sob demanda
 */
import { computeDesign, DEFAULT_INPUT, BEVEL_PRESET } from './math/design.js';
import { ParamForm } from './ui/form.js';
import { renderMessages, renderTable } from './ui/report.js';
import { Viewer } from './view/scene.js';
import { initCad, exportStep } from './cad/cad-client.js';

const $ = (s) => /** @type {HTMLElement} */ (document.querySelector(s));
const STORAGE_KEY = 'engrenagens-helicoidais:v1';
const storageKeyFor = (type) => `${STORAGE_KEY}:${type}`;

/** Parâmetros padrão de cada tipo de par. */
function defaultsFor(type) {
  const base = structuredClone(DEFAULT_INPUT);
  if (type !== 'bevel') return base;
  const p = structuredClone(BEVEL_PRESET);
  return { ...base, ...p, type: 'bevel', g1: { ...base.g1, ...p.g1 }, g2: { ...base.g2, ...p.g2 } };
}
/** Últimos parâmetros válidos salvos para o tipo (ou o padrão). */
function savedFor(type) {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKeyFor(type)) || 'null');
    if (saved && saved.g1 && saved.g2) {
      const d = defaultsFor(type);
      return { ...d, ...saved, type, g1: { ...d.g1, ...saved.g1 }, g2: { ...d.g2, ...saved.g2 } };
    }
  } catch { /* ignora */ }
  return defaultsFor(type);
}

const form = new ParamForm(/** @type {HTMLFormElement} */ ($('#form')));
const viewer = new Viewer($('#viewport'));
let design = null;
let input = null;
let cadBusy = false;

// ------------------------------------------------------------------ parâmetros iniciais
const lastType = localStorage.getItem(`${STORAGE_KEY}:type`) === 'bevel' ? 'bevel' : 'helical';
form.write(savedFor(lastType));
let currentType = lastType;

// ------------------------------------------------------------------ recálculo
function recompute() {
  form.syncVisibility();
  input = form.read();
  design = computeDesign(input);
  form.mark(design.errors, design.warnings);
  form.showDerived(design, input);
  renderMessages($('#messages'), design);
  renderTable($('#table'), design);

  const badge = $('#status-badge');
  if (!design.ok) { badge.textContent = 'Inválido'; badge.className = 'badge err'; }
  else if (design.warnings.length) { badge.textContent = `Válido · ${design.warnings.length} aviso(s)`; badge.className = 'badge warn'; }
  else { badge.textContent = 'Válido'; badge.className = 'badge ok'; }

  // geometria só é gerada para pares viáveis
  $('#invalid-overlay').classList.toggle('hidden', design.ok);
  viewer.setDesign(design.ok ? design : null);
  updateSpeedText();
  updateExportButtons();
  if (design.ok) {
    localStorage.setItem(storageKeyFor(input.type), JSON.stringify(input));
    localStorage.setItem(`${STORAGE_KEY}:type`, input.type);
  }
  $('#subtitle').textContent = input.type === 'bevel'
    ? 'Par cônico reto · eixos concorrentes a 90° · exportação STEP sólida'
    : 'Par cilíndrico externo · eixos paralelos (0°) · exportação STEP sólida';
}

let timer = 0;
$('#form').addEventListener('input', () => {
  clearTimeout(timer);
  timer = window.setTimeout(recompute, 120);
});
$('#form').addEventListener('change', (ev) => {
  // troca de tipo de par: carrega os últimos parâmetros daquele tipo
  const t = /** @type {HTMLInputElement} */ (ev.target);
  if (t.name === 'type' && t.value !== currentType) {
    currentType = t.value;
    form.write(savedFor(currentType));
    recompute();
    viewer.fit();
    return;
  }
  recompute();
});
$('#btn-defaults').addEventListener('click', () => {
  form.write(defaultsFor(currentType));
  recompute();
  viewer.fit();
});

// ------------------------------------------------------------------ visualização e simulação
for (const btn of document.querySelectorAll('[data-vis]')) {
  btn.addEventListener('click', () => {
    document.querySelectorAll('[data-vis]').forEach((b) => b.classList.toggle('active', b === btn));
    viewer.setVisibility(/** @type {HTMLElement} */ (btn).dataset.vis);
    viewer.fit();
  });
}
$('#btn-fit').addEventListener('click', () => viewer.fit());
$('#btn-play').addEventListener('click', () => {
  viewer.playing = !viewer.playing;
  $('#btn-play').textContent = viewer.playing ? '⏸ Pausar' : '▶ Girar';
});
$('#btn-reset').addEventListener('click', () => viewer.resetSimulation());
const speed = /** @type {HTMLInputElement} */ ($('#speed'));
speed.addEventListener('input', () => {
  viewer.rpm1 = Number(speed.value);
  updateSpeedText();
});
function updateSpeedText() {
  $('#speed-out').textContent = `${viewer.rpm1} rpm`;
  $('#speed2').textContent = design && design.ok
    ? `Eng. 2: ${(-viewer.rpm1 * design.pair.ratio).toFixed(2)} rpm (i = ${design.pair.ratio.toFixed(3)})`
    : '';
}

// ------------------------------------------------------------------ exportação STEP
function updateExportButtons() {
  for (const b of document.querySelectorAll('[data-export]')) {
    /** @type {HTMLButtonElement} */ (b).disabled = !design || !design.ok || cadBusy;
  }
}

function setStatus(text, cls = '') {
  for (const el of document.querySelectorAll('.js-export-status')) {
    el.textContent = text;
    el.className = `export-status js-export-status muted ${cls}`;
  }
}

function fileName(which) {
  const { g1, g2, pair } = design;
  if (pair.type === 'bevel') {
    const base = `m${pair.m}`;
    if (which === 'g1') return `conica1_z${g1.z}_${base}.step`;
    if (which === 'g2') return `conica2_z${g2.z}_${base}.step`;
    return `conjunto_conico_z${g1.z}-z${g2.z}_${base}.step`;
  }
  const tag = (g) => `z${g.z}`;
  const base = `mn${pair.mn}_b${pair.betaDeg}`;
  if (which === 'g1') return `engrenagem1_${tag(g1)}_${base}_${g1.hand === 'R' ? 'dir' : 'esq'}.step`;
  if (which === 'g2') return `engrenagem2_${tag(g2)}_${base}_${g2.hand === 'R' ? 'dir' : 'esq'}.step`;
  return `conjunto_${tag(g1)}-${tag(g2)}_${base}_a${pair.a.toFixed(2)}.step`;
}

for (const btn of document.querySelectorAll('[data-export]')) {
  btn.addEventListener('click', async () => {
    if (!design || !design.ok || cadBusy) return;
    const which = /** @type {any} */ (/** @type {HTMLElement} */ (btn).dataset.export);
    const snapshot = design;
    const name = fileName(which);
    cadBusy = true;
    updateExportButtons();
    setStatus('Gerando sólido B-rep no OCCT… (a primeira vez inclui baixar o núcleo CAD, ~23 MB)', 'busy');
    try {
      const r = await exportStep(snapshot, which);
      const blob = new Blob([r.text], { type: 'application/step' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
      setStatus(`✔ ${name} — ${(r.text.length / 1024).toFixed(0)} kB, ${(r.ms / 1000).toFixed(1)} s, volume ${r.volumes.map((v) => v.toFixed(1)).join(' + ')} mm³`);
    } catch (e) {
      setStatus(`Falha na exportação: ${e.message}`, 'error');
    } finally {
      cadBusy = false;
      updateExportButtons();
    }
  });
}

recompute();

// pré-carrega o OCCT em segundo plano para a primeira exportação ser mais rápida
setTimeout(() => {
  setStatus('Carregando núcleo CAD (OCCT) em segundo plano…', 'busy');
  initCad()
    .then((r) => setStatus(`Núcleo CAD pronto (${(r.ms / 1000).toFixed(1)} s).`))
    .catch((e) => setStatus(`Núcleo CAD indisponível (${e.message}). Verifique a conexão para exportar STEP.`, 'error'));
}, 800);

// para testes automatizados
Object.assign(window, { __app: { viewer, get design() { return design; }, recompute, form } });
