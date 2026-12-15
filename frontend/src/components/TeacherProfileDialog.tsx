import {
  Avatar,
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  Tab,
  Tabs,
  Typography,
} from "@mui/material";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useAuth } from "../context/AuthContext";
import { useIsMobile } from "../hooks/useIsMobile";
import type { Teacher } from "../api/types";
import { nameById, useDepartments } from "../hooks/useReferenceData";
import DocumentsTab from "./documents/DocumentsTab";

function Field({ label, value }: { label: string; value: string | number | null | undefined }) {
  if (value === null || value === undefined || value === "") return null;
  return (
    <Box>
      <Typography variant="caption" color="text.secondary" sx={{ display: "block" }}>
        {label}
      </Typography>
      <Typography variant="body2" sx={{ whiteSpace: "pre-wrap" }}>
        {value}
      </Typography>
    </Box>
  );
}

export default function TeacherProfileDialog({
  teacher,
  onClose,
  showDocuments = false,
  initialTab = "info",
}: {
  teacher: Teacher;
  onClose: () => void;
  /** Adds the "Documents" tab for the rector or dean (/teachers). */
  showDocuments?: boolean;
  initialTab?: "info" | "documents";
}) {
  const { t } = useTranslation();
  const isMobile = useIsMobile();
  const { user } = useAuth();
  const { data: departments } = useDepartments();
  const withTabs = showDocuments && (user?.role === "RECTOR" || user?.role === "DEAN");
  const [tab, setTab] = useState<"info" | "documents">(withTabs ? initialTab : "info");

  return (
    <Dialog open onClose={onClose} maxWidth="sm" fullWidth fullScreen={isMobile}>
      <DialogTitle>{teacher.full_name}</DialogTitle>
      {withTabs && (
        <Tabs value={tab} onChange={(_, value) => setTab(value)} variant="fullWidth" sx={{ borderBottom: 1, borderColor: "divider" }}>
          <Tab value="info" label={t("documents.tab_info")} sx={{ minHeight: 48 }} />
          <Tab value="documents" label={t("documents.tab_documents")} sx={{ minHeight: 48 }} />
        </Tabs>
      )}
      <DialogContent sx={{ display: "flex", flexDirection: "column", gap: 2, pt: withTabs ? 2 : undefined }}>
        {tab === "documents" && <DocumentsTab ownerKind="TEACHER" ownerId={teacher.id} ownerName={teacher.full_name} />}
        {tab === "info" && <>
        <Box sx={{ display: "flex", alignItems: "center", gap: 2 }}>
          <Avatar src={teacher.photo ?? undefined} sx={{ width: 88, height: 88, fontSize: 32 }}>
            {teacher.full_name.charAt(0)}
          </Avatar>
          <Box>
            <Typography variant="body2" color="text.secondary">
              {nameById(departments, teacher.department_id, (d) => d.name)}
            </Typography>
            <Typography variant="caption" color="text.secondary">
              {t("teachers.username_label")}: {teacher.username}
            </Typography>
          </Box>
        </Box>

        <Divider />

        <Box sx={{ display: "flex", flexWrap: "wrap", gap: 2 }}>
          <Box sx={{ minWidth: 160 }}>
            <Field label={t("teachers.degree")} value={teacher.academic_degree} />
          </Box>
          <Box sx={{ minWidth: 160 }}>
            <Field label={t("teachers.phone")} value={teacher.phone} />
          </Box>
          <Box sx={{ minWidth: 160 }}>
            <Field label={t("teachers.hired")} value={teacher.hire_date} />
          </Box>
          <Box sx={{ minWidth: 160 }}>
            <Field label={t("teachers.experience_years")} value={teacher.teaching_experience_years} />
          </Box>
        </Box>

        <Field label={t("teachers.education")} value={teacher.education} />
        <Field label={t("teachers.competency")} value={teacher.competency} />
        <Field label={t("teachers.previous_subjects")} value={teacher.previous_subjects} />
        <Field label={t("teachers.can_teach")} value={teacher.can_teach} />
        <Field label={t("teachers.bio")} value={teacher.bio} />
        </>}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>{t("common.close")}</Button>
      </DialogActions>
    </Dialog>
  );
}
