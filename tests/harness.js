// Mini-harness de testes para o navegador (sem dependências).
const results = [];

export function test(name, fn) {
  results.push({ name, fn });
}

export function assert(cond, msg) {
  if (!cond) throw new Error(msg || 'asserção falhou');
}

export function near(actual, expected, tol, msg = '') {
  if (!(Math.abs(actual - expected) <= tol)) {
    throw new Error(`${msg} esperado ${expected} ± ${tol}, obtido ${actual}`);
  }
}

/** Executa todos os testes registrados e mostra no elemento #out. Retorna { pass, fail }. */
export async function run(out, group) {
  let pass = 0;
  let fail = 0;
  const h = document.createElement('h2');
  h.textContent = group;
  out.appendChild(h);
  const list = results.splice(0);
  for (const { name, fn } of list) {
    const li = document.createElement('div');
    const t0 = performance.now();
    try {
      const info = await fn();
      pass++;
      li.className = 'pass';
      li.textContent = `✔ ${name}${info ? ' — ' + info : ''} (${Math.round(performance.now() - t0)} ms)`;
    } catch (e) {
      fail++;
      li.className = 'fail';
      li.textContent = `✘ ${name} — ${e && e.message ? e.message : e}`;
      console.error(name, e);
    }
    out.appendChild(li);
  }
  return { pass, fail };
}
