/* ------------------------------------------------------------------ *
 * regression.ts — minimal gradient-descent fitter, no deps.
 *
 * Used to PROPOSE weights: fit how well each component predicts a target,
 * then normalize the positive coefficients into weights that sum to 1.
 * Features are assumed pre-scaled to ~[0,1] so coefficients are comparable.
 * ------------------------------------------------------------------ */

export type FitResult = { weights: number[]; bias: number; iterations: number };

export function fitGradientDescent(
  X: number[][],
  y: number[],
  opts: { type: "logistic" | "linear"; lr?: number; iters?: number; l2?: number } 
): FitResult {
  const lr = opts.lr ?? 0.1;
  const iters = opts.iters ?? 4000;
  const l2 = opts.l2 ?? 0.001;
  const n = X.length;
  const dim = n ? X[0].length : 0;
  const w = new Array(dim).fill(0);
  let b = 0;
  if (!n) return { weights: w, bias: b, iterations: 0 };

  const sigmoid = (z: number) => 1 / (1 + Math.exp(-z));

  for (let it = 0; it < iters; it++) {
    const gw = new Array(dim).fill(0);
    let gb = 0;
    for (let i = 0; i < n; i++) {
      let z = b;
      for (let j = 0; j < dim; j++) z += w[j] * X[i][j];
      const pred = opts.type === "logistic" ? sigmoid(z) : z;
      const err = pred - y[i];
      for (let j = 0; j < dim; j++) gw[j] += err * X[i][j];
      gb += err;
    }
    for (let j = 0; j < dim; j++) w[j] -= lr * (gw[j] / n + l2 * w[j]);
    b -= lr * (gb / n);
  }
  return { weights: w, bias: b, iterations: iters };
}

/** Clamp negatives to 0 and normalize to sum 1. Falls back to equal weights. */
export function normalizeToWeights(coeffs: number[]): number[] {
  const pos = coeffs.map((c) => Math.max(0, c));
  const sum = pos.reduce((s, x) => s + x, 0);
  if (sum <= 0) return coeffs.map(() => 1 / coeffs.length);
  return pos.map((c) => Math.round((c / sum) * 1000) / 1000);
}
