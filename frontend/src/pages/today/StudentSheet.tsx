import CloseIcon from "@mui/icons-material/Close";
import {
  Alert,
  Avatar,
  Box,
  Button,
  Dialog,
  Drawer,
  IconButton,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
  useMediaQuery,
  useTheme,
} from "@mui/material";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { notesApi } from "../../api/entities";
import type { AttendanceStatus, NoteVisibility, RosterStudent } from "../../api/types";
import { apiErrorMessage } from "../../lib/errors";
import { tileLabelKey, useTileColors } from "./AttendanceTile";

const GRADES = [100, 90, 80, 70];

/** Long press on a student (canvas T2 step 3): status, grade (exam only) and a note. A sheet from
 *  the bottom on the phone, a dialog on the computer. */
export default function StudentSheet({
  row,
  lessonTitle,
  isExam,
  onStatus,
  onScore,
  onProfile,
  onClose,
}: {
  row: RosterStudent;
  lessonTitle: string;
  isExam: boolean;
  onStatus: (s: AttendanceStatus) => void;
  onScore: (v: number | null) => void;
  onProfile: () => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  const phone = useMediaQuery(theme.breakpoints.down("md"));
  const colors = useTileColors();
  const queryClient = useQueryClient();
  const [note, setNote] = useState("");
  const [visibility, setVisibility] = useState<NoteVisibility>("PRIVATE");
  const [otherGrade, setOtherGrade] = useState(row.score != null && !GRADES.includes(row.score) ? String(row.score) : "");
  const locked = Boolean(row.excuse_reason);
  const status = row.attendance_status ?? "PRESENT";

  const noteMutation = useMutation({
    mutationFn: () => notesApi.create(row.student_id, { body: note.trim(), visibility }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["notes", row.student_id] });
      onClose();
    },
  });

  function done() {
    if (noteMutation.isPending) return;
    if (note.trim()) noteMutation.mutate();
    else onClose();
  }

  const body = (
    <Box sx={{ p: 2.5, pt: phone ? 1 : 2.5, display: "flex", flexDirection: "column", gap: 2 }}>
      {phone && <Box sx={{ width: 40, height: 4, borderRadius: 2, bgcolor: "divider", mx: "auto" }} />}
      <Box sx={{ display: "flex", alignItems: "center", gap: 1.5 }}>
        <Avatar sx={{ bgcolor: "primary.main", color: "primary.contrastText", fontWeight: 700 }}>{row.full_name.charAt(0)}</Avatar>
        <Box sx={{ flex: 1, minWidth: 0 }}>
          <Typography sx={{ fontWeight: 700 }} noWrap>
            {row.full_name}
          </Typography>
          <Typography variant="body2" color="text.secondary" noWrap>
            {lessonTitle}
          </Typography>
        </Box>
        <IconButton aria-label={t("common.close")} onClick={done}>
          <CloseIcon />
        </IconButton>
      </Box>

      <Box>
        <Typography variant="overline" color="text.secondary" component="div" sx={{ mb: 0.75 }}>
          {t("rd.sheet.attendance")}
        </Typography>
        {locked && (
          <Alert severity="info" sx={{ mb: 1 }}>
            {t("rd.lesson.excused_lock", { reason: row.excuse_reason })}
          </Alert>
        )}
        <Box sx={{ display: "grid", gridTemplateColumns: "repeat(2, 1fr)", gap: 1 }}>
          {(["PRESENT", "ABSENT", "LATE", "EXCUSED"] as AttendanceStatus[]).map((s) => {
            const c = colors(s);
            const on = status === s;
            return (
              <Button
                key={s}
                disabled={locked}
                aria-pressed={on}
                onClick={() => onStatus(s)}
                sx={{
                  minHeight: 52,
                  bgcolor: on ? c.bg : "background.paper",
                  color: on ? c.fg : "text.primary",
                  border: 1.5,
                  borderColor: on ? (s === "PRESENT" ? "text.primary" : c.bg) : "divider",
                  "&:hover": { bgcolor: on ? c.bg : "action.hover" },
                }}
              >
                {t(tileLabelKey(s))}
              </Button>
            );
          })}
        </Box>
      </Box>

      <Box sx={{ opacity: isExam ? 1 : 0.6 }}>
        <Typography variant="overline" color="text.secondary" component="div" sx={{ mb: 0.75 }}>
          {isExam ? t("rd.sheet.grade") : t("rd.sheet.grade_closed")}
        </Typography>
        <Box sx={{ display: "flex", gap: 1, flexWrap: "wrap" }}>
          {GRADES.map((g) => (
            <Button
              key={g}
              disabled={!isExam}
              variant={row.score === g ? "contained" : "outlined"}
              onClick={() => {
                setOtherGrade("");
                onScore(row.score === g ? null : g);
              }}
              sx={{ minWidth: 60 }}
            >
              {g}
            </Button>
          ))}
          <TextField
            disabled={!isExam}
            size="small"
            type="number"
            placeholder={t("rd.sheet.other")}
            value={otherGrade}
            onChange={(e) => {
              setOtherGrade(e.target.value);
              const v = e.target.value === "" ? null : Math.max(0, Math.min(100, Number(e.target.value)));
              onScore(v);
            }}
            slotProps={{ htmlInput: { min: 0, max: 100, inputMode: "numeric", "aria-label": t("rd.sheet.other") } }}
            sx={{ width: 96, "& .MuiOutlinedInput-root": { minHeight: 48 } }}
          />
        </Box>
      </Box>

      <Box>
        <TextField
          label={t("rd.sheet.note")}
          multiline
          minRows={2}
          fullWidth
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
        <ToggleButtonGroup
          exclusive
          fullWidth
          value={visibility}
          onChange={(_e, v) => v && setVisibility(v)}
          sx={{ mt: 1 }}
          aria-label={t("journal.note_visibility")}
        >
          <ToggleButton value="PRIVATE">{t("rd.sheet.note_private")}</ToggleButton>
          <ToggleButton value="SHARED">{t("rd.sheet.note_shared")}</ToggleButton>
        </ToggleButtonGroup>
        {visibility === "SHARED" && (
          <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 0.5 }}>
            {t("rd.sheet.note_shared_hint")}
          </Typography>
        )}
      </Box>

      {noteMutation.error && <Alert severity="error">{apiErrorMessage(noteMutation.error, t("common.failed_to_save"), t)}</Alert>}

      <Box sx={{ display: "flex", gap: 1 }}>
        <Button variant="outlined" onClick={onProfile} sx={{ flex: 1 }}>
          {t("rd.sheet.profile")}
        </Button>
        <Button variant="contained" size="large" onClick={done} disabled={noteMutation.isPending} sx={{ flex: 2 }}>
          {t("rd.sheet.done")}
        </Button>
      </Box>
    </Box>
  );

  return phone ? (
    <Drawer anchor="bottom" open onClose={done} slotProps={{ paper: { role: "dialog", "aria-modal": true } }}>
      {body}
    </Drawer>
  ) : (
    <Dialog open onClose={done} fullWidth maxWidth="xs">
      {body}
    </Dialog>
  );
}
