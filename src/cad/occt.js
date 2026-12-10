// Carrega o OCCT (WebAssembly) e o replicad uma única vez. Funciona na página e em Web Worker.
import { OCCT_JS, OCCT_WASM, REPLICAD } from './deps.js';

let promise = null;

/** @returns {Promise<any>} módulo replicad pronto para uso */
export function loadReplicad() {
  if (!promise) {
    promise = (async () => {
      const [ocMod, R] = await Promise.all([import(OCCT_JS), import(REPLICAD)]);
      const OC = await ocMod.default({ locateFile: () => OCCT_WASM });
      R.setOC(OC);
      return R;
    })();
    promise.catch(() => { promise = null; }); // permite nova tentativa se a rede falhar
  }
  return promise;
}
