import { Alert, Box, Button, ButtonBase, Dialog, Drawer, TextField, Typography, useMediaQuery, useTheme } from "@mui/material";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { monitoringApi } from "../../api/entities";
import type { LessonMark, LessonMarkKind, TeacherSessionLogRow } from "../../api/types";
import { useConfirm } from "../../context/ConfirmContext";
import { apiErrorMessage } from "../../lib/errors";

const REASONS: { kind: LessonMarkKind; label: string; hint: string }[] = [
  { kind: "FORGOT_TO_OPEN", label: "rd.mtoday.reason_forgot", hint: "rd.mtoday.reason_forgot_hint" },
  { kind: "EXCUSED", label: "rd.mtoday.reason_excused", hint: "rd.mtoday.reason_excused_hint" },
  { kind: "CANCELLED", label: "rd.mtoday.reason_cancelled", hint: "rd.mtoday.reason_cancelled_hint" },
];

export const reasonLabelKey = (kind: LessonMarkKind) => REASONS.find((r) => r.kind === kind)?.label ?? kind;

/** Reason for a lesson that was never opened (canvas M1 step 2): three big choices, an optional
 *  note, one button. Such a lesson then no longer counts as missed. */
export default function ReasonSheet({
  teacherName,
  row,
  onClose,
  onMarked,
}: {
  teacherName: string;
  row: TeacherSessionLogRow;
  onClose: () => void;
  onMarked: (mark: LessonMark) => void;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  const phone = useMediaQuery(theme.breakpoints.down("md"));
  const queryClient = useQueryClient();
  const confirm = useConfirm();
  const [kind, setKind] = useState<LessonMarkKind | null>(row.mark?.kind ?? null);
  const [comment, setComment] = useState(row.mark?.comment ?? "");

  const save = useMutation({
    mutationFn: () =>
      monitoringApi.upsertMark({ schedule_entry_id: row.schedule_entry_id, date: row.date, kind: kind!, comment: comment.trim() || null }),
    onSuccess: (mark) => {
      void queryClient.invalidateQueries({ queryKey: ["monitoring"] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard-teacher-monitoring"] });
      onMarked(mark);
    },
  });

  const remove = useMutation({
    mutationFn: () => monitoringApi.removeMark(row.mark!.id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["monitoring"] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard-teacher-monitoring"] });
      onClose();
    },
  });

  const body = (
    <Box sx={{ p: 2.5, pt: phone ? 1 : 2.5, display: "flex", flexDirection: "column", gap: 1.5 }}>
      {phone && <Box sx={{ width: 40, height: 4, borderRadius: 2, bgcolor: "divider", mx: "auto", mb: 1 }} />}
      <Box>
        <Typography variant="body2" color="text.secondary">
          {row.subject_name} · {row.group_name} · {row.date.slice(8, 10)}.{row.date.slice(5, 7)}
        </Typography>
        <Typography variant="h6" component="h2">
          {teacherName}
        </Typography>
      </Box>
      {REASONS.map((r) => {
        const on = kind === r.kind;
        return (
          <ButtonBase
            key={r.kind}
            aria-pressed={on}
            onClick={() => setKind(r.kind)}
            sx={{
              justifyContent: "flex-start",
              textAlign: "left",
              minHeight: 60,
              px: 2,
              py: 1,
              borderRadius: "12px",
              border: on ? 2 : 1.5,
              borderColor: on ? "primary.main" : "divider",
              bgcolor: on ? "action.selected" : "background.paper",
            }}
          >
            <Box>
              <Typography sx={{ fontWeight: 700 }}>{t(r.label)}</Typography>
              <Typography variant="body2" color="text.secondary">
                {t(r.hint)}
              </Typography>
            </Box>
          </ButtonBase>
        );
      })}
      <TextField
        label={t("rd.mtoday.reason_note")}
        multiline
        minRows={2}
        value={comment}
        onChange={(e) => setComment(e.target.value.slice(0, 500))}
      />
      <Typography variant="body2" color="text.secondary">
        {t("rd.mtoday.reason_hint")}
      </Typography>
      {row.mark && (
        <Button color="error" disabled={remove.isPending} onClick={async () => {
            // The lesson turns «missed» again — asked first, as in the old monitoring (AC-2.12).
            if (await confirm({ message: t("monitoring.remove_mark_confirm"), confirmLabel: t("rd.mon.remove_mark") })) remove.mutate();
          }} sx={{ alignSelf: "flex-start" }}>
          {t("rd.mon.remove_mark")}
        </Button>
      )}
      {remove.error && <Alert severity="error">{apiErrorMessage(remove.error, t("common.failed_to_delete"), t)}</Alert>}
      {save.error && <Alert severity="error">{apiErrorMessage(save.error, t("common.failed_to_save"), t)}</Alert>}
      <Box sx={{ display: "flex", gap: 1 }}>
        <Button variant="outlined" onClick={onClose} sx={{ flex: 1 }}>
          {t("common.cancel")}
        </Button>
        <Button variant="contained" size="large" disabled={!kind || save.isPending} onClick={() => save.mutate()} sx={{ flex: 2 }}>
          {t("rd.mtoday.mark")}
        </Button>
      </Box>
    </Box>
  );
  return phone ? (
    <Drawer anchor="bottom" open onClose={onClose} slotProps={{ paper: { role: "dialog", "aria-modal": true } }}>
      {body}
    </Drawer>
  ) : (
    <Dialog open onClose={onClose} fullWidth maxWidth="xs">
      {body}
    </Dialog>
  );
}
