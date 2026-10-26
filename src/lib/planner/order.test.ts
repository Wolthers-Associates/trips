import { describe, expect, it } from "vitest";
import { orderStops } from "./order";

const lineMatrix = (n: number) => Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => Math.abs(i - j) * 600));

describe("orderStops", () => {
  it("visits collinear stops in order between fixed start and end", () => {
    expect(orderStops(lineMatrix(4))).toEqual([0, 1]);
  });

  it("returns an empty order with no stops", () => {
    expect(orderStops(lineMatrix(2))).toEqual([]);
  });

  it("finds the shortest tour on a small set (2-opt after nearest neighbour)", () => {
    // start 0 and end 5 at the same spot; stops 1..4 on a square. Optimal tour goes around the square.
    const pts = [[0, 0], [0, 1], [1, 1], [1, 0], [0.4, 0.5], [0, 0]];
    const m = pts.map((a) => pts.map((b) => Math.round(Math.hypot(a[0] - b[0], a[1] - b[1]) * 1000)));
    const order = orderStops(m);
    const route = [0, ...order.map((i) => i + 1), 5];
    const cost = route.slice(1).reduce((sum, p, k) => sum + m[route[k]][p], 0);
    const perms = (xs: number[]): number[][] => (xs.length <= 1 ? [xs] : xs.flatMap((x) => perms(xs.filter((y) => y !== x)).map((r) => [x, ...r])));
    const best = Math.min(...perms([1, 2, 3, 4]).map((p) => [0, ...p, 5].slice(1).reduce((sum, q, k) => sum + m[[0, ...p, 5][k]][q], 0)));
    expect(order).toHaveLength(4);
    expect(cost).toBe(best);
  });
});
