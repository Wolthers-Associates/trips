// Visiting order for a trip. The matrix covers [start, ...stops, end] in
// seconds; returns stop indexes (0-based into stops). Nearest neighbour from
// the start, then 2-opt with start and end fixed. Trips have at most a few
// dozen stops, so full re-costing per swap is cheap and handles asymmetry.
export function orderStops(matrix: number[][]): number[] {
  const n = matrix.length - 2;
  if (n <= 0) return [];
  const end = n + 1;

  const route = [0];
  const left = new Set(Array.from({ length: n }, (_, i) => i + 1));
  while (left.size) {
    const from = route[route.length - 1];
    let next = -1;
    for (const c of left) if (next === -1 || matrix[from][c] < matrix[from][next]) next = c;
    route.push(next);
    left.delete(next);
  }
  route.push(end);

  const cost = (r: number[]) => r.slice(1).reduce((sum, p, k) => sum + matrix[r[k]][p], 0);
  let best = cost(route);
  let improved = true;
  while (improved) {
    improved = false;
    for (let i = 1; i < route.length - 2; i++) {
      for (let j = i + 1; j < route.length - 1; j++) {
        const candidate = [...route.slice(0, i), ...route.slice(i, j + 1).reverse(), ...route.slice(j + 1)];
        const c = cost(candidate);
        if (c < best) {
          route.splice(0, route.length, ...candidate);
          best = c;
          improved = true;
        }
      }
    }
  }
  return route.slice(1, -1).map((p) => p - 1);
}
