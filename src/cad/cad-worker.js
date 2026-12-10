// Web Worker (módulo): gera sólidos OCCT e STEP fora da thread da interface.
import { loadReplicad } from './occt.js';
import { exportStepText } from './gear-solid.js';

self.onmessage = async (ev) => {
  const { id, cmd } = ev.data;
  try {
    if (cmd === 'init') {
      const t0 = performance.now();
      await loadReplicad();
      self.postMessage({ id, ok: true, ms: performance.now() - t0 });
    } else if (cmd === 'step') {
      const t0 = performance.now();
      const { text, volumes } = await exportStepText(ev.data.design, ev.data.which);
      self.postMessage({ id, ok: true, text, volumes, ms: performance.now() - t0 });
    } else {
      throw new Error(`comando desconhecido: ${cmd}`);
    }
  } catch (e) {
    self.postMessage({ id, ok: false, error: String(e && e.message ? e.message : e) });
  }
};
