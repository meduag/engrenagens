// @ts-check
/**
 * Verificação numérica de interferência no plano transversal.
 *
 * Gira o par ao longo de um passo angular da Eng. 1 (com a relação de transmissão exata) e,
 * a cada passo, testa se algum ponto do contorno de uma engrenagem entra no material da outra.
 * Em engrenagens helicoidais, toda seção transversal engrena igual (só defasada), então uma
 * seção basta. O teste usa a forma real do modelo (inclusive o pé simplificado e o
 * arredondamento), não só as fórmulas da evolvente.
 */
import { profilePolyline, penetration } from './profile.js';

/**
 * @param {any} g1
 * @param {any} g2
 * @param {number} a   distância entre centros (mm)
 * @param {number} R2  fase inicial da Eng. 2 (rad)
 * @param {{ steps?: number, theta0?: number }} [opts]
 * @returns {{ maxPen: number, worstTheta1: number }}
 */
export function sweepInterference(g1, g2, a, R2, opts = {}) {
  const steps = opts.steps ?? 120;
  const pts1 = profilePolyline(g1, { invPoints: 24, arcStep: (1.5 * Math.PI) / 180 });
  const pts2 = profilePolyline(g2, { invPoints: 24, arcStep: (1.5 * Math.PI) / 180 });
  // só os pontos que podem alcançar a outra engrenagem
  const near2 = pts2.filter((p) => Math.hypot(p[0], p[1]) > a - g1.ra - 1e-9);
  const near1 = pts1.filter((p) => Math.hypot(p[0], p[1]) > a - g2.ra - 1e-9);
  const ratio = g1.z / g2.z;
  const pitch1 = (2 * Math.PI) / g1.z;
  let maxPen = 0;
  let worstTheta1 = 0;
  for (let i = 0; i < steps; i++) {
    const th1 = (opts.theta0 ?? 0) + (pitch1 * i) / steps;
    const th2 = R2 - th1 * ratio;
    const c1 = Math.cos(th1), s1 = Math.sin(th1);
    const c2 = Math.cos(th2), s2 = Math.sin(th2);
    // pontos da Eng. 2 → referencial da Eng. 1
    for (const p of near2) {
      const gx = c2 * p[0] - s2 * p[1] + a;
      const gy = s2 * p[0] + c2 * p[1];
      if (gx * gx + gy * gy > g1.ra * g1.ra) continue;
      const q = [c1 * gx + s1 * gy, -s1 * gx + c1 * gy];
      const pen = penetration(g1, q);
      if (pen > maxPen) { maxPen = pen; worstTheta1 = th1; }
    }
    // pontos da Eng. 1 → referencial da Eng. 2
    for (const p of near1) {
      const gx = c1 * p[0] - s1 * p[1] - a;
      const gy = s1 * p[0] + c1 * p[1];
      if (gx * gx + gy * gy > g2.ra * g2.ra) continue;
      const q = [c2 * gx + s2 * gy, -s2 * gx + c2 * gy];
      const pen = penetration(g2, q);
      if (pen > maxPen) { maxPen = pen; worstTheta1 = th1; }
    }
  }
  return { maxPen, worstTheta1 };
}
