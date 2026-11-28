const factorialCache: number[] = [1];
function factorial(n: number): number {
  for (let i = factorialCache.length; i <= n; i++) factorialCache[i] = factorialCache[i - 1] * i;
  return factorialCache[n];
}

export function poissonPmf(k: number, lambda: number): number {
  return (Math.exp(-lambda) * Math.pow(lambda, k)) / factorial(k);
}

/** Dixon-Coles low-score correction */
function tau(x: number, y: number, lh: number, la: number, rho: number): number {
  if (x === 0 && y === 0) return 1 - lh * la * rho;
  if (x === 0 && y === 1) return 1 + lh * rho;
  if (x === 1 && y === 0) return 1 + la * rho;
  if (x === 1 && y === 1) return 1 - rho;
  return 1;
}

/** matrix[h][a] = P(home scores h, away scores a), normalised */
export function scoreMatrix(lh: number, la: number, rho = -0.1, max = 10): number[][] {
  const m: number[][] = [];
  let total = 0;
  for (let h = 0; h <= max; h++) {
    m[h] = [];
    for (let a = 0; a <= max; a++) {
      const p = Math.max(0, poissonPmf(h, lh) * poissonPmf(a, la) * tau(h, a, lh, la, rho));
      m[h][a] = p;
      total += p;
    }
  }
  for (const row of m) for (let a = 0; a < row.length; a++) row[a] /= total;
  return m;
}

export function summarize(m: number[][]) {
  let home = 0, draw = 0, away = 0, over25 = 0, btts = 0, expected = 0;
  const dist = [0, 0, 0, 0, 0, 0];
  const exact: number[] = [];
  const scores: { h: number; a: number; p: number }[] = [];
  for (let h = 0; h < m.length; h++) {
    for (let a = 0; a < m[h].length; a++) {
      const p = m[h][a];
      if (h > a) home += p;
      else if (h === a) draw += p;
      else away += p;
      if (h + a > 2) over25 += p;
      dist[Math.min(5, h + a)] += p;
      exact[h + a] = (exact[h + a] ?? 0) + p;
      expected += (h + a) * p;
      if (h > 0 && a > 0) btts += p;
      scores.push({ h, a, p });
    }
  }
  scores.sort((x, y) => y.p - x.p);
  const goals = {
    expected,
    dist,
    over15: 1 - dist[0] - dist[1],
    over25,
    over35: 1 - dist[0] - dist[1] - dist[2] - dist[3],
    // most likely exact number of goals (not the 5+ bucket)
    likely: exact.indexOf(Math.max(...exact)),
  };
  return { home, draw, away, over25, btts, topScores: scores.slice(0, 5), goals };
}
