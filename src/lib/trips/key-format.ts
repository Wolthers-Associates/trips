const MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];

// JOH-JUL27: the client's first three letters, the start month and year.
export function makeTripKey(clientName: string, startDate: string): string {
  const letters = clientName
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toUpperCase()
    .replace(/[^A-Z]/g, "");
  const prefix = (letters + "XXX").slice(0, 3);
  const [year, month] = startDate.split("-");
  return `${prefix}-${MONTHS[Number(month) - 1]}${year.slice(2)}`;
}
