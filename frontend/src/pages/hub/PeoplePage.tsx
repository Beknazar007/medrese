import { Box, ToggleButton, ToggleButtonGroup } from "@mui/material";
import { lazy, Suspense } from "react";
import { useTranslation } from "react-i18next";
import { useSearchParams } from "react-router-dom";
import { LinearProgress } from "@mui/material";

const TeachersPage = lazy(() => import("../TeachersPage"));
const StudentsPage = lazy(() => import("../StudentsPage"));

/** «Адамдар»: teachers and students on one screen with a switch; the choice is kept in the address
 *  so «Артка» from a profile returns to the same list. */
export default function PeoplePage() {
  const { t } = useTranslation();
  const [params, setParams] = useSearchParams();
  const tab = params.get("tab") === "students" ? "students" : "teachers";
  return (
    <>
      <Box sx={{ maxWidth: 420, mb: 2 }}>
        <ToggleButtonGroup
          exclusive
          fullWidth
          value={tab}
          onChange={(_e, v) => v && setParams(v === "students" ? { tab: v } : {}, { replace: true })}
          aria-label={t("rd.nav.people")}
        >
          <ToggleButton value="teachers">{t("nav.teachers")}</ToggleButton>
          <ToggleButton value="students">{t("nav.students")}</ToggleButton>
        </ToggleButtonGroup>
      </Box>
      <Suspense fallback={<LinearProgress />}>{tab === "students" ? <StudentsPage /> : <TeachersPage />}</Suspense>
    </>
  );
}
