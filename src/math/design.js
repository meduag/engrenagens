// @ts-check
/** Ponto de entrada dos cálculos: escolhe o tipo de par. */
import { computeDesign as computeHelical } from './gear.js';
import { computeBevelDesign } from './bevel.js';

export { DEFAULT_INPUT, BEVEL_PRESET } from './gear.js';

/** @param {any} input */
export function computeDesign(input) {
  return input.type === 'bevel' ? computeBevelDesign(input) : computeHelical(input);
}
