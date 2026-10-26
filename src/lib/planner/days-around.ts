/** The day plus the one after it (whose morning drive starts from it), within the trip. */
export function daysAround(days: string[], endDate: string): string[] {
  const next = (d: string) => {
    const [y, m, dd] = d.split("-").map(Number);
    return new Date(Date.UTC(y, m - 1, dd + 1)).toISOString().slice(0, 10);
  };
  return [...new Set(days.flatMap((d) => [d, next(d)]))].filter((d) => d <= endDate).sort();
}
