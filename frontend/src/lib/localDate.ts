// Calendar dates as plain "YYYY-MM-DD" strings in the device's local time (Asia/Bishkek for the madrasa).
// Never Date.toISOString(): it is UTC, which in Bishkek (UTC+6) is still "yesterday" until 06:00, and
// turns a local midnight (first day of a month or year) into the previous day.
const pad = (n: number) => String(n).padStart(2, "0");

export const isoOf = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

export const todayIso = () => isoOf(new Date());

/** "YYYY-MM-DD" n years after today; 29 February becomes 28 February when the target year has none
 *  (the same rule as the server's limit for a document's valid-until date). */
export const yearsAheadIso = (years: number) => {
  const today = new Date();
  const target = new Date(today.getFullYear() + years, today.getMonth(), today.getDate());
  if (target.getMonth() !== today.getMonth()) target.setDate(0);
  return isoOf(target);
};

/** One display format for dates everywhere in a card, "DD.MM.YYYY", whatever the browser's locale.
 *  A plain "YYYY-MM-DD" is shown as that calendar day; a timestamp is shown as the local day. */
export const formatDate = (value: string) => {
  const plain = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (plain) return `${plain[3]}.${plain[2]}.${plain[1]}`;
  const d = new Date(value);
  return `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()}`;
};
