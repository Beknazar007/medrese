import AutoStoriesOutlinedIcon from "@mui/icons-material/AutoStoriesOutlined";
import CalendarMonthOutlinedIcon from "@mui/icons-material/CalendarMonthOutlined";
import InsightsOutlinedIcon from "@mui/icons-material/InsightsOutlined";
import MenuBookOutlinedIcon from "@mui/icons-material/MenuBookOutlined";
import MoreHorizIcon from "@mui/icons-material/MoreHoriz";
import PeopleOutlineIcon from "@mui/icons-material/PeopleAltOutlined";
import PersonOutlineIcon from "@mui/icons-material/PersonOutlined";
import SettingsOutlinedIcon from "@mui/icons-material/SettingsOutlined";
import TodayOutlinedIcon from "@mui/icons-material/TodayOutlined";
import type { ReactNode } from "react";

export type Section = "today" | "monitoring" | "people" | "study" | "settings" | "more" | "schedule" | "me" | "hifz";

export interface NavTab {
  section: Section;
  to: string;
  labelKey: string;
  icon: ReactNode;
}

const TAB: Record<Section, NavTab> = {
  today: { section: "today", to: "/today", labelKey: "rd.nav.today", icon: <TodayOutlinedIcon /> },
  monitoring: { section: "monitoring", to: "/monitoring", labelKey: "rd.nav.monitoring", icon: <InsightsOutlinedIcon /> },
  people: { section: "people", to: "/people", labelKey: "rd.nav.people", icon: <PeopleOutlineIcon /> },
  study: { section: "study", to: "/study", labelKey: "rd.nav.study", icon: <MenuBookOutlinedIcon /> },
  settings: { section: "settings", to: "/settings", labelKey: "rd.nav.settings", icon: <SettingsOutlinedIcon /> },
  more: { section: "more", to: "/more", labelKey: "rd.nav.more", icon: <MoreHorizIcon /> },
  schedule: { section: "schedule", to: "/schedule", labelKey: "rd.nav.schedule", icon: <CalendarMonthOutlinedIcon /> },
  me: { section: "me", to: "/me", labelKey: "rd.nav.me", icon: <PersonOutlineIcon /> },
  hifz: { section: "hifz", to: "/hifz-journal", labelKey: "rd.nav.hifz", icon: <AutoStoriesOutlinedIcon /> },
};

export type Role = "RECTOR" | "DEAN" | "TEACHER";

/** Tabs of the main menu. Phone: at most four, the rest of management lives under «Дагы».
 *  Computer: one line per section, so «Окуу» and «Жөндөөлөр» get their own place. */
export function navTabs(role: Role | undefined, phone: boolean, teachesHifz: boolean): NavTab[] {
  if (role === "TEACHER") {
    return teachesHifz ? [TAB.today, TAB.hifz, TAB.schedule, TAB.me] : [TAB.today, TAB.schedule, TAB.me];
  }
  if (role === "RECTOR" || role === "DEAN") {
    return phone
      ? [TAB.today, TAB.monitoring, TAB.people, TAB.more]
      : [TAB.today, TAB.monitoring, TAB.people, TAB.study, TAB.settings];
  }
  return [];
}

// Which main section a page belongs to, so the right tab stays lit on pages opened from a hub.
const SECTION_OF: [string, Section][] = [
  ["/today", "today"],
  ["/lesson", "today"],
  ["/hifz-lesson", "today"],
  ["/monitoring", "monitoring"],
  ["/people", "people"],
  ["/teachers", "people"],
  ["/students", "people"],
  ["/study", "study"],
  ["/assignments", "study"],
  ["/excuses", "study"],
  ["/subjects", "study"],
  ["/groups", "study"],
  ["/reports", "study"],
  ["/dashboard", "study"],
  ["/settings", "settings"],
  ["/semesters", "settings"],
  ["/non-working-days", "settings"],
  ["/rooms", "settings"],
  ["/timeslots", "settings"],
  ["/departments", "settings"],
  ["/users", "settings"],
  ["/me", "me"],
  ["/my-class", "me"],
  ["/more", "more"],
];

export function sectionOf(pathname: string, role: Role | undefined, phone: boolean): Section | null {
  if (pathname.startsWith("/schedule")) return role === "TEACHER" ? "schedule" : phone ? "more" : "study";
  if (pathname.startsWith("/hifz-journal")) return role === "TEACHER" ? "hifz" : phone ? "more" : "study";
  const hit = SECTION_OF.find(([prefix]) => pathname === prefix || pathname.startsWith(prefix + "/"));
  if (!hit) return null;
  let s = hit[1];
  if (role !== "TEACHER" && s === "me") s = "settings";
  if (phone && role !== "TEACHER" && (s === "study" || s === "settings")) s = "more";
  return s;
}

/** Top-level pages have no «Артка» button: they are reached from the menu itself. */
export function isTopLevel(pathname: string): boolean {
  return ["/today", "/monitoring", "/people", "/study", "/settings", "/more", "/schedule", "/me", "/hifz-journal"].includes(
    pathname,
  );
}

/** Where «Артка» leads from a sub-page when there is no history to go back to (opened by link). */
export function parentOf(pathname: string, role: Role | undefined, phone: boolean): string {
  const s = sectionOf(pathname, role, phone);
  if (!s) return "/today";
  return TAB[s].to;
}
