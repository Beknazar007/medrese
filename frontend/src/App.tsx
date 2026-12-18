import { lazy } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Navigate, Route, BrowserRouter as Router, Routes, useParams } from "react-router-dom";
import { AuthProvider } from "./context/AuthContext";
import { ConfirmProvider } from "./context/ConfirmContext";
import Layout from "./Layout";
import LoginPage from "./pages/LoginPage";
import ProtectedRoute from "./ProtectedRoute";
import RoleRoute from "./RoleRoute";
import ColorModeProvider from "./context/ColorModeProvider";

// Each page is its own chunk: a teacher no longer downloads the rector's dashboard, schedule
// editor, etc. on first open. Layout shows a thin progress bar while a page chunk loads.
const AssignmentsPage = lazy(() => import("./pages/AssignmentsPage"));
const DashboardPage = lazy(() => import("./pages/DashboardPage"));
const DepartmentsPage = lazy(() => import("./pages/DepartmentsPage"));
const GroupsPage = lazy(() => import("./pages/GroupsPage"));
const NonWorkingDaysPage = lazy(() => import("./pages/NonWorkingDaysPage"));
const RoomsPage = lazy(() => import("./pages/RoomsPage"));
const SchedulePage = lazy(() => import("./pages/schedule/SchedulePage"));
const SemestersPage = lazy(() => import("./pages/SemestersPage"));
const StudentsPage = lazy(() => import("./pages/StudentsPage"));
const ExcusesPage = lazy(() => import("./pages/ExcusesPage"));
const SubjectsPage = lazy(() => import("./pages/SubjectsPage"));
const TeachersPage = lazy(() => import("./pages/TeachersPage"));
const MonitoringPage = lazy(() => import("./pages/monitoring/MonitoringPage"));
const TeacherLessonsPage = lazy(() => import("./pages/monitoring/TeacherLessonsPage"));
const TeacherClassPage = lazy(() => import("./pages/teacher/TeacherClassPage"));
const HifzJournalPage = lazy(() => import("./pages/teacher/HifzJournalPage"));
const TimeSlotsPage = lazy(() => import("./pages/TimeSlotsPage"));
const UsersPage = lazy(() => import("./pages/UsersPage"));
const TodayPage = lazy(() => import("./pages/today/TodayPage"));
const LessonPage = lazy(() => import("./pages/today/LessonPage"));
const PeoplePage = lazy(() => import("./pages/hub/PeoplePage"));
const StudyPage = lazy(() => import("./pages/hub/StudyPage"));
const SettingsPage = lazy(() => import("./pages/hub/SettingsPage"));
const MorePage = lazy(() => import("./pages/hub/MorePage"));
const MePage = lazy(() => import("./pages/hub/MePage"));
const ReportsPage = lazy(() => import("./pages/ReportsPage"));

const queryClient = new QueryClient();

export default function App() {
  return (
    <ColorModeProvider>
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <ConfirmProvider>
          <Router>
            <Routes>
              <Route path="/login" element={<LoginPage />} />
              <Route
                element={
                  <ProtectedRoute>
                    <Layout />
                  </ProtectedRoute>
                }
              >
                <Route
                  path="/dashboard"
                  element={
                    <RoleRoute roles={["RECTOR", "DEAN"]}>
                      <DashboardPage />
                    </RoleRoute>
                  }
                />
                <Route
                  path="/departments"
                  element={
                    <RoleRoute roles={["RECTOR", "DEAN"]}>
                      <DepartmentsPage />
                    </RoleRoute>
                  }
                />
                <Route
                  path="/users"
                  element={
                    <RoleRoute roles={["RECTOR"]}>
                      <UsersPage />
                    </RoleRoute>
                  }
                />
                <Route
                  path="/teachers"
                  element={
                    <RoleRoute roles={["RECTOR", "DEAN"]}>
                      <TeachersPage />
                    </RoleRoute>
                  }
                />
                <Route
                  path="/subjects"
                  element={
                    <RoleRoute roles={["RECTOR", "DEAN"]}>
                      <SubjectsPage />
                    </RoleRoute>
                  }
                />
                <Route
                  path="/groups"
                  element={
                    <RoleRoute roles={["RECTOR", "DEAN"]}>
                      <GroupsPage />
                    </RoleRoute>
                  }
                />
                <Route
                  path="/assignments"
                  element={
                    <RoleRoute roles={["RECTOR", "DEAN"]}>
                      <AssignmentsPage />
                    </RoleRoute>
                  }
                />
                <Route
                  path="/semesters"
                  element={
                    <RoleRoute roles={["RECTOR"]}>
                      <SemestersPage />
                    </RoleRoute>
                  }
                />
                <Route
                  path="/non-working-days"
                  element={
                    <RoleRoute roles={["RECTOR"]}>
                      <NonWorkingDaysPage />
                    </RoleRoute>
                  }
                />
                <Route
                  path="/rooms"
                  element={
                    <RoleRoute roles={["RECTOR"]}>
                      <RoomsPage />
                    </RoleRoute>
                  }
                />
                <Route
                  path="/timeslots"
                  element={
                    <RoleRoute roles={["RECTOR"]}>
                      <TimeSlotsPage />
                    </RoleRoute>
                  }
                />
                <Route
                  path="/students"
                  element={
                    <RoleRoute roles={["RECTOR", "DEAN"]}>
                      <StudentsPage />
                    </RoleRoute>
                  }
                />
                <Route
                  path="/excuses"
                  element={
                    <RoleRoute roles={["RECTOR", "DEAN"]}>
                      <ExcusesPage />
                    </RoleRoute>
                  }
                />
                <Route
                  path="/monitoring"
                  element={
                    <RoleRoute roles={["RECTOR", "DEAN"]}>
                      <MonitoringPage />
                    </RoleRoute>
                  }
                />
                <Route
                  path="/monitoring/teacher/:teacherId"
                  element={
                    <RoleRoute roles={["RECTOR", "DEAN"]}>
                      <TeacherLessonsPage />
                    </RoleRoute>
                  }
                />
                <Route
                  path="/my-class"
                  element={
                    <RoleRoute roles={["TEACHER"]}>
                      <TeacherClassPage />
                    </RoleRoute>
                  }
                />
                <Route
                  path="/hifz-journal"
                  element={
                    <RoleRoute roles={["TEACHER", "RECTOR", "DEAN"]}>
                      <HifzJournalPage />
                    </RoleRoute>
                  }
                />
                <Route path="/today" element={<TodayPage />} />
                <Route
                  path="/lesson/:entryId"
                  element={
                    <RoleRoute roles={["TEACHER"]}>
                      <LessonPage />
                    </RoleRoute>
                  }
                />
                <Route
                  path="/hifz-lesson/:entryId"
                  element={
                    <RoleRoute roles={["TEACHER"]}>
                      <HifzLessonRedirect />
                    </RoleRoute>
                  }
                />
                <Route
                  path="/people"
                  element={
                    <RoleRoute roles={["RECTOR", "DEAN"]}>
                      <PeoplePage />
                    </RoleRoute>
                  }
                />
                <Route
                  path="/study"
                  element={
                    <RoleRoute roles={["RECTOR", "DEAN"]}>
                      <StudyPage />
                    </RoleRoute>
                  }
                />
                <Route
                  path="/settings"
                  element={
                    <RoleRoute roles={["RECTOR", "DEAN"]}>
                      <SettingsPage />
                    </RoleRoute>
                  }
                />
                <Route
                  path="/more"
                  element={
                    <RoleRoute roles={["RECTOR", "DEAN"]}>
                      <MorePage />
                    </RoleRoute>
                  }
                />
                <Route
                  path="/reports"
                  element={
                    <RoleRoute roles={["RECTOR", "DEAN"]}>
                      <ReportsPage />
                    </RoleRoute>
                  }
                />
                <Route path="/me" element={<MePage />} />
                <Route path="/schedule" element={<SchedulePage />} />
                <Route path="*" element={<Navigate to="/today" replace />} />
              </Route>
            </Routes>
          </Router>
          </ConfirmProvider>
        </AuthProvider>
      </QueryClientProvider>
    </ColorModeProvider>
  );
}

/** The hafiz lesson opens in the full hifz journal (decision 19.12: its table was handier than one
 *  student per screen); old links to /hifz-lesson/<id> still land on the right lesson. */
function HifzLessonRedirect() {
  const { entryId } = useParams();
  return <Navigate to={`/hifz-journal?entry=${encodeURIComponent(entryId ?? "")}`} replace />;
}
