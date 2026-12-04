/** The day card to open the trip page at: null unless the trip is running (start <= today <= end); then today if it has a card, else the next day with one, else the last. */
export function scrollTarget(days: string[], today: string, startDate: string, endDate: string): string | null {
  if (today < startDate || today > endDate || days.length === 0) return null;
  const sorted = [...days].sort();
  if (sorted.includes(today)) return today;
  return sorted.find((d) => d > today) ?? sorted[sorted.length - 1];
}
