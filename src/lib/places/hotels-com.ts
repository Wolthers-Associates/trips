// A Hotels.com search for one night, so staff can check price and availability.
function nextDay(day: string): string {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + 1)).toISOString().slice(0, 10);
}

export function hotelsComUrl(args: { name: string; town: string | null; checkIn: string; adults: number }): string {
  const params = new URLSearchParams({
    destination: args.town ? `${args.name}, ${args.town}` : args.name,
    startDate: args.checkIn,
    endDate: nextDay(args.checkIn),
    adults: String(Math.max(1, args.adults)),
  });
  return `https://www.hotels.com/Hotel-Search?${params}`;
}
