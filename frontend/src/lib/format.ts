import type { TFunction } from "i18next";

/** «Шаршемби, 16-декабрь» style date line. Names come from the locale files: browsers have no Kyrgyz
 *  calendar data (Chrome prints «M12 16, Wed»), so Intl cannot be used for the main language. */
export function longDate(d: Date, t: TFunction): string {
  return t("rd.date.long", {
    weekday: t(`rd.date.weekday_${d.getDay()}`),
    day: d.getDate(),
    month: t(`rd.date.month_${d.getMonth()}`),
  });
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
