// @ts-check
/**
 * Painel de parâmetros: lê/escreve os campos [data-field] e marca campos com problema.
 * O formato do objeto de entrada é o de DEFAULT_INPUT (src/math/gear.js).
 */

const get = (obj, path) => path.split('.').reduce((o, k) => (o == null ? o : o[k]), obj);
const set = (obj, path, v) => {
  const ks = path.split('.');
  const last = ks.pop();
  const o = ks.reduce((acc, k) => (acc[k] ??= {}), obj);
  o[last] = v;
};

export class ParamForm {
  /** @param {HTMLFormElement} form */
  constructor(form) {
    this.form = form;
    /** @type {HTMLInputElement[]} */
    this.fields = [...form.querySelectorAll('[data-field]')];
  }

  /** Preenche o formulário. */
  write(input) {
    for (const el of this.fields) {
      const v = get(input, el.dataset.field);
      if (el.type === 'radio') el.checked = el.value === v;
      else el.value = v ?? '';
    }
    this.syncVisibility();
  }

  /** Lê o formulário (números vazios/inválidos viram NaN, e a validação os reporta). */
  read() {
    const input = {};
    for (const el of this.fields) {
      const f = el.dataset.field;
      if (el.type === 'radio') { if (el.checked) set(input, f, el.value); continue; }
      if (el.tagName === 'SELECT') { set(input, f, el.value); continue; }
      set(input, f, el.value.trim() === '' ? NaN : Number(el.value.replace(',', '.')));
    }
    return input;
  }

  /** Mostra/esconde campos conforme os modos escolhidos. */
  syncVisibility() {
    const input = this.read();
    for (const k of ['g1', 'g2']) {
      const card = this.form.querySelector(`.gear.${k}`);
      const byDa = input[k].zMode === 'da';
      card.querySelector('.zrow').classList.toggle('hidden', byDa);
      card.querySelector('.darow').classList.toggle('hidden', !byDa);
    }
    const bevel = input.type === 'bevel';
    document.body.classList.toggle('mode-bevel', bevel);
    const manual = input.cdMode === 'manual' && !bevel;
    this.form.querySelector('#cd-manual-row').classList.toggle('hidden', !manual);
    const x2 = /** @type {HTMLInputElement} */ (this.form.querySelector('[data-field="g2.x"]'));
    x2.disabled = manual;
    x2.title = manual ? 'Com distância manual, x₂ é calculado (Σx − x₁)' : '';
    /** @type {HTMLInputElement} */ (this.form.querySelector('#hand2')).value = input.hand1 === 'R' ? 'esquerda (oposta)' : 'direita (oposta)';
  }

  /** Destaca campos com erro/aviso. */
  mark(errors, warnings) {
    for (const el of this.fields) el.classList.remove('invalid', 'warned');
    const byField = (f) => this.fields.filter((el) => el.dataset.field === f);
    for (const w of warnings) byField(w.field).forEach((el) => el.classList.add('warned'));
    for (const e of errors) byField(e.field).forEach((el) => el.classList.add('invalid'));
  }

  /** Atualiza campos calculados exibidos (x₂ em modo manual, texto derivado). */
  showDerived(design, input) {
    const x2 = /** @type {HTMLInputElement} */ (this.form.querySelector('[data-field="g2.x"]'));
    if (input.cdMode === 'manual' && input.type !== 'bevel' && design.g2) x2.value = design.g2.x.toFixed(4);
    for (const k of ['g1', 'g2']) {
      const p = this.form.querySelector(`#${k}-derived`);
      const g = design[k];
      p.textContent = g
        ? `z = ${g.z} · d = ${g.d.toFixed(3)} · dₐ = ${g.da.toFixed(3)} · d_f = ${g.df.toFixed(3)} mm`
        : '';
    }
    const hint = this.form.querySelector('#cd-hint');
    hint.textContent = design.pair && design.pair.type !== 'bevel'
      ? input.cdMode === 'manual'
        ? `Referência (Σx = 0): a₀ = ${design.pair.a0.toFixed(3)} mm. A diferença é absorvida por deslocamento de perfil (Σx = ${design.pair.sumX.toFixed(4)}).`
        : `a = ${design.pair.a.toFixed(4)} mm (a partir de x₁ + x₂ = ${design.pair.sumX.toFixed(4)}).`
      : '';
  }
}
