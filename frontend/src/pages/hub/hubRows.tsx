import AdminPanelSettingsOutlinedIcon from "@mui/icons-material/AdminPanelSettingsOutlined";
import AccountTreeOutlinedIcon from "@mui/icons-material/AccountTreeOutlined";
import AssignmentIndOutlinedIcon from "@mui/icons-material/AssignmentIndOutlined";
import AutoStoriesOutlinedIcon from "@mui/icons-material/AutoStoriesOutlined";
import BeachAccessOutlinedIcon from "@mui/icons-material/BeachAccessOutlined";
import BarChartOutlinedIcon from "@mui/icons-material/BarChartOutlined";
import CalendarMonthOutlinedIcon from "@mui/icons-material/CalendarMonthOutlined";
import DescriptionOutlinedIcon from "@mui/icons-material/DescriptionOutlined";
import EventBusyOutlinedIcon from "@mui/icons-material/EventBusyOutlined";
import GroupsOutlinedIcon from "@mui/icons-material/GroupsOutlined";
import MeetingRoomOutlinedIcon from "@mui/icons-material/MeetingRoomOutlined";
import MenuBookOutlinedIcon from "@mui/icons-material/MenuBookOutlined";
import ScheduleOutlinedIcon from "@mui/icons-material/ScheduleOutlined";
import type { TFunction } from "i18next";
import type { MenuRow } from "../../components/ui/MenuList";

type Role = "RECTOR" | "DEAN" | "TEACHER" | undefined;

/** «Окуу»: the timetable of the whole medrese stays first (decision 16.12), then the rest. */
export function studyRows(role: Role, t: TFunction): MenuRow[] {
  if (role !== "RECTOR" && role !== "DEAN") return [];
  return [
    { label: t("rd.more.schedule_all"), to: "/schedule", icon: <CalendarMonthOutlinedIcon /> },
    { label: t("nav.assignments"), to: "/assignments", icon: <AssignmentIndOutlinedIcon /> },
    { label: t("nav.excuses"), to: "/excuses", icon: <EventBusyOutlinedIcon /> },
    { label: t("nav.subjects"), to: "/subjects", icon: <MenuBookOutlinedIcon /> },
    { label: t("nav.groups"), to: "/groups", icon: <GroupsOutlinedIcon /> },
    { label: t("nav.hifz_journal"), to: "/hifz-journal", icon: <AutoStoriesOutlinedIcon /> },
    { label: t("rd.reports.title"), to: "/reports", icon: <DescriptionOutlinedIcon /> },
    { label: t("rd.more.stats"), to: "/dashboard", icon: <BarChartOutlinedIcon /> },
  ];
}

/** «Жөндөөлөр»: the dean has no semesters, rooms, periods or accounts (server rules too). */
export function settingsRows(role: Role, t: TFunction): MenuRow[] {
  if (role !== "RECTOR" && role !== "DEAN") return [];
  const rows: MenuRow[] = [];
  if (role === "RECTOR") {
    rows.push(
      { label: t("nav.semesters"), to: "/semesters", icon: <CalendarMonthOutlinedIcon /> },
      { label: t("nav.non_working_days"), to: "/non-working-days", icon: <BeachAccessOutlinedIcon /> },
      { label: t("nav.timeslots"), to: "/timeslots", icon: <ScheduleOutlinedIcon /> },
      { label: t("nav.rooms"), to: "/rooms", icon: <MeetingRoomOutlinedIcon /> },
    );
  }
  rows.push({ label: t("nav.departments"), to: "/departments", icon: <AccountTreeOutlinedIcon /> });
  if (role === "RECTOR") rows.push({ label: t("nav.admin_accounts"), to: "/users", icon: <AdminPanelSettingsOutlinedIcon /> });
  return rows;
}
