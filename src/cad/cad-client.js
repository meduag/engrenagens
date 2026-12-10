// Interface (thread principal) para o worker CAD. Uma requisição por vez é suficiente aqui.
let worker = null;
let seq = 0;
const pending = new Map();

function getWorker() {
  if (!worker) {
    worker = new Worker(new URL('./cad-worker.js', import.meta.url), { type: 'module' });
    worker.onmessage = (ev) => {
      const p = pending.get(ev.data.id);
      if (!p) return;
      pending.delete(ev.data.id);
      if (ev.data.ok) p.resolve(ev.data);
      else p.reject(new Error(ev.data.error));
    };
    worker.onerror = (ev) => {
      for (const p of pending.values()) p.reject(new Error(ev.message || 'falha no worker CAD'));
      pending.clear();
      worker = null;
    };
  }
  return worker;
}

function call(msg) {
  return new Promise((resolve, reject) => {
    const id = ++seq;
    pending.set(id, { resolve, reject });
    getWorker().postMessage({ ...msg, id });
  });
}

/** Pré-carrega o OCCT (≈ 23 MB na primeira vez; depois fica no cache do navegador). */
export const initCad = () => call({ cmd: 'init' });

/**
 * @param {{g1:any,g2:any,pair:any}} design
 * @param {'g1'|'g2'|'pair'} which
 * @returns {Promise<{ text: string, volumes: number[], ms: number }>}
 */
export const exportStep = (design, which) => call({ cmd: 'step', design: { g1: design.g1, g2: design.g2, pair: design.pair }, which });
