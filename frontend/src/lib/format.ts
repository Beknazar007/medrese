/** «Шаршемби, 16-декабрь» style date line in the interface language (falls back to Russian names
 *  where the browser has no Kyrgyz calendar data). */
const KY_DAYS = ["Жекшемби", "Дүйшөмбү", "Шейшемби", "Шаршемби", "Бейшемби", "Жума", "Ишемби"];
const KY_MONTHS = ["январь", "февраль", "март", "апрель", "май", "июнь", "июль", "август", "сентябрь", "октябрь", "ноябрь", "декабрь"];

export function longDate(d: Date, lang: string): string {
  // Browsers have no Kyrgyz calendar names (Chrome prints «M12 16, Wed»), so Kyrgyz is spelled here.
  if (lang.startsWith("ky")) return `${KY_DAYS[d.getDay()]}, ${d.getDate()}-${KY_MONTHS[d.getMonth()]}`;
  try {
    return new Intl.DateTimeFormat(lang, { weekday: "long", day: "numeric", month: "long" }).format(d);
  } catch {
    return new Intl.DateTimeFormat("ru", { weekday: "long", day: "numeric", month: "long" }).format(d);
  }
}

export function capitalize(s: string): string {
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : s;
}

/** Given name for a greeting: «Мамытов Азамат» → «Азамат» (surname comes first in the madrasa's lists). */
export function givenName(fullName: string | null | undefined): string {
  const parts = (fullName ?? "").trim().split(/\s+/).filter(Boolean);
  return parts.length >= 2 ? parts[1] : (parts[0] ?? "");
}

/** A server timestamp is UTC; SQLite drops the zone («2026-12-16T07:53:00»), and a bare string would be
 *  read as local time — 6 hours off in Bishkek. */
export function parseServerTime(iso: string): Date {
  return new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(iso) ? iso : `${iso}Z`);
}

export function hhmm(iso: string): string {
  const d = parseServerTime(iso);
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}
