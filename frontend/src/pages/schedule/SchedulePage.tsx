import { useMediaQuery, useTheme } from "@mui/material";
import { lazy } from "react";
import { useAuth } from "../../context/AuthContext";

const TeacherSchedulePage = lazy(() => import("./TeacherSchedulePage"));
const ManagerScheduleMobile = lazy(() => import("./ManagerScheduleMobile"));
const ScheduleGridPage = lazy(() => import("../ScheduleGridPage"));

/** «Жадыбал»: the teacher's own week; management gets one day per screen on the phone and the
 *  full week grid on the computer. */
export default function SchedulePage() {
  const { user } = useAuth();
  const theme = useTheme();
  const phone = useMediaQuery(theme.breakpoints.down("md"));
  if (user?.role === "TEACHER") return <TeacherSchedulePage />;
  return phone ? <ManagerScheduleMobile /> : <ScheduleGridPage />;
}
