// One palette for the whole app, so "present / late / excused / absent" and the chart colors
// look the same on every page. Fills are for bars, dots and chip backgrounds; `ink` versions are
// readable as text on the current theme (light or dark).

export type AttendanceKey = "present" | "late" | "excused" | "absent";

// Redesign 2026-12 (canvas «Основа»): statuses differ by word AND brightness, so they still read
// in grey-scale and for colour-blind teachers. «Келди» is the default and stays quiet (white tile).
export const STATUS_FILL: Record<AttendanceKey, string> = {
  present: "#2E7D4F",
  late: "#F2B54B",
  excused: "#5B6474",
  absent: "#B3410E",
};

/** Solid status colours (chips, buttons). Same in both themes; pair with STATUS_ON for the text. */
export const STATUS_SOLID: Record<AttendanceKey, string> = {
  present: "#2E7D4F",
  late: "#F2B54B",
  excused: "#5B6474",
  absent: "#B3410E",
};

/** Text colour on a STATUS_SOLID fill: «Кечикти» is a light amber, so its text is dark. */
export const STATUS_ON: Record<AttendanceKey, string> = {
  present: "#fff",
  late: "#3A2A06",
  excused: "#fff",
  absent: "#fff",
};

/** Plaques (soft notices): background + text, per theme. */
export const PLAQUE = {
  light: {
    ok: { bg: "#E7F3EC", fg: "#1F5C38" },
    warn: { bg: "#FDF1DC", fg: "#6B4300" },
    err: { bg: "#FCE9E1", fg: "#8A2F08" },
    info: { bg: "#E6ECF7", fg: "#234a8c" },
    muted: { bg: "#EEF0F3", fg: "#3D4552" },
  },
  dark: {
    ok: { bg: "#16301F", fg: "#8FD3A0" },
    warn: { bg: "#3A2A0C", fg: "#F2C66B" },
    err: { bg: "#3A1A12", fg: "#F59C7C" },
    info: { bg: "#1B2A45", fg: "#A9C4F5" },
    muted: { bg: "#22262C", fg: "#C3C9D3" },
  },
} as const;
export type PlaqueTone = keyof typeof PLAQUE.light;

// Colors used as text or thin tracks depend on the theme: dark ink on a light page, light ink at
// night. They are CSS variables, set per theme in ColorModeProvider from these tables.
const MODE_VARS = {
  light: {
    "--ink-present": "#1F5C38",
    "--ink-late": "#8A5A00",
    "--ink-excused": "#4B5565",
    "--ink-absent": "#B3410E",
    "--ink-neutral": "#1B2433",
    "--track": "#E3E8F0",
    "--tint-absent": "rgba(198,40,40,.06)",
    "--tint-late": "rgba(224,134,0,.08)",
  },
  dark: {
    "--ink-present": "#8FD3A0",
    "--ink-late": "#F2C66B",
    "--ink-excused": "#C3C9D3",
    "--ink-absent": "#F59C7C",
    "--ink-neutral": "#ECEEF2",
    "--track": "#2E3238",
    "--tint-absent": "rgba(240,112,112,.12)",
    "--tint-late": "rgba(242,178,90,.12)",
  },
} as const;

export function paletteCssVars(mode: "light" | "dark"): Record<string, string> {
  return MODE_VARS[mode];
}

/** Status colors that are readable as text on the current theme's background. */
export const STATUS_INK: Record<AttendanceKey, string> = {
  present: "var(--ink-present)",
  late: "var(--ink-late)",
  excused: "var(--ink-excused)",
  absent: "var(--ink-absent)",
};

/** Tone colors for numbers: good / warning / bad, readable as text. */
export const TONE_INK = {
  neutral: "var(--ink-neutral)",
  good: STATUS_INK.present,
  warning: STATUS_INK.late,
  bad: STATUS_INK.absent,
} as const;

export const CHART_BLUE = "#2f5fb3";
export const TRACK = "var(--track)";

/** Distinct colors for groups on the timetable. */
export const GROUP_COLORS = ["#2a78d6", "#eb6834", "#1baf7a", "#eda100", "#e87ba4", "#008300", "#4a3aa7", "#e34948"];

/** Black or white text, whichever reads better on `hex` (WCAG relative luminance). */
export function textOn(hex: string): string {
  const n = parseInt(hex.replace("#", ""), 16);
  const lin = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  const l = 0.2126 * lin((n >> 16) & 255) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255);
  // Contrast against white is 1.05/(l+0.05); against black (l+0.05)/0.05 — pick the larger.
  return 1.05 / (l + 0.05) >= (l + 0.05) / 0.05 ? "#fff" : "rgba(0,0,0,0.87)";
}

/** A chip / badge style with a status fill and readable text. */
export function filledSx(hex: string) {
  return { bgcolor: hex, color: textOn(hex) };
}

export type DocumentMark = "expiring" | "expired" | "missing";

/** Document marks are solid status fills, not soft plaques: «N күн калды», «Мөөнөтү өттү» and «Жок» must
 *  stay clearly different side by side in both themes (documents AC-49). */
export function documentStatusColors(mode: "light" | "dark"): Record<DocumentMark, { bgcolor: string; color: string }> {
  if (mode === "dark") {
    return {
      expiring: { bgcolor: "#F2C66B", color: "#2A1E05" },
      expired: { bgcolor: "#F07A5A", color: "#2A0E05" },
      missing: { bgcolor: "#9AA3B2", color: "#14181F" },
    };
  }
  return {
    expiring: { bgcolor: STATUS_SOLID.late, color: STATUS_ON.late },
    expired: { bgcolor: STATUS_SOLID.absent, color: STATUS_ON.absent },
    missing: { bgcolor: STATUS_SOLID.excused, color: STATUS_ON.excused },
  };
}
