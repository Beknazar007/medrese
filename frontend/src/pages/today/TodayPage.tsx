import { lazy } from "react";
import { useAuth } from "../../context/AuthContext";

const TeacherTodayPage = lazy(() => import("./TeacherTodayPage"));
const ManagerTodayPage = lazy(() => import("./ManagerTodayPage"));

/** «Бүгүн» is the first screen of every role: the teacher's lessons, or management's queue of decisions. */
export default function TodayPage() {
  const { user } = useAuth();
  return user?.role === "TEACHER" ? <TeacherTodayPage /> : <ManagerTodayPage />;
}
