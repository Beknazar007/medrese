import { Alert, Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, Typography, useMediaQuery, useTheme } from "@mui/material";
import { useTranslation } from "react-i18next";
import type { AttendanceStatus, RosterStudent } from "../../api/types";
import type { countAttendance } from "../../lib/attendance";
import { hhmm, parseServerTime } from "../../lib/format";
import { tileLabelKey, useTileColors } from "./AttendanceTile";

/** «Сабакты аяктоо» (canvas T2 step 4): the result at a glance, then one tap to finish. */
export default function FinishLessonDialog({
  open,
  title,
  checkedInAt,
  roster,
  counts,
  pending,
  error,
  onConfirm,
  onClose,
}: {
  open: boolean;
  title: string;
  checkedInAt: string | null;
  roster: RosterStudent[];
  counts: ReturnType<typeof countAttendance>;
  pending: boolean;
  error: string | null;
  onConfirm: () => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  const phone = useMediaQuery(theme.breakpoints.down("sm"));
  const colors = useTileColors();
  const now = new Date();
  const minutes = checkedInAt ? Math.max(0, Math.round((now.getTime() - parseServerTime(checkedInAt).getTime()) / 60000)) : null;
  const statuses: AttendanceStatus[] = ["PRESENT", "ABSENT", "LATE", "EXCUSED"];
  const namesOf = (s: AttendanceStatus) => roster.filter((r) => r.attendance_status === s).map((r) => r.full_name);

  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="xs" fullScreen={phone}>
      <DialogTitle component="div">
        <Typography variant="body2" color="text.secondary">
          {title}
        </Typography>
        <Typography variant="h6" component="h2">
          {t("rd.lesson.finish_title")}
        </Typography>
        {checkedInAt && minutes != null && (
          <Typography variant="body2" color="text.secondary">
            {t("rd.lesson.minutes", { from: hhmm(checkedInAt), to: hhmm(now.toISOString()), n: minutes })}
          </Typography>
        )}
      </DialogTitle>
      <DialogContent sx={{ display: "flex", flexDirection: "column", gap: 2 }}>
        <Box sx={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 1 }}>
          {statuses.map((s) => {
            const c = colors(s);
            const n = s === "PRESENT" ? counts.PRESENT : counts[s];
            return (
              <Box key={s} sx={{ bgcolor: c.bg, color: c.fg, border: 1, borderColor: c.border, borderRadius: "12px", p: 1, textAlign: "center" }}>
                <Typography sx={{ fontSize: 22, fontWeight: 700 }}>{n}</Typography>
                <Typography sx={{ fontSize: 11, fontWeight: 700 }} noWrap>
                  {t(tileLabelKey(s))}
                </Typography>
              </Box>
            );
          })}
        </Box>
        {(["ABSENT", "LATE", "EXCUSED"] as AttendanceStatus[]).some((s) => namesOf(s).length) && (
          <Box>
            {(["ABSENT", "LATE", "EXCUSED"] as AttendanceStatus[]).map((s) =>
              namesOf(s).length ? (
                <Typography key={s} variant="body2" sx={{ mb: 0.5 }}>
                  <b>{t(tileLabelKey(s))}:</b> {namesOf(s).join(", ")}
                </Typography>
              ) : null,
            )}
          </Box>
        )}
        {error && <Alert severity="error">{error}</Alert>}
      </DialogContent>
      <DialogActions sx={{ flexDirection: "column", alignItems: "stretch", "& > :not(style) ~ :not(style)": { ml: 0 } }}>
        <Button variant="contained" size="large" onClick={onConfirm} disabled={pending}>
          {t("rd.lesson.finish")}
        </Button>
        <Button variant="outlined" onClick={onClose}>
          {t("rd.lesson.back_edit")}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
