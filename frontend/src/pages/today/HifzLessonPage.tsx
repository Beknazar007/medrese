import LockOutlinedIcon from "@mui/icons-material/LockOutlined";
import { Alert, Avatar, Box, Button, ButtonBase, CircularProgress, IconButton, Paper, TextField, Typography } from "@mui/material";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useParams } from "react-router-dom";
import { hifzApi } from "../../api/entities";
import type { AttendanceStatus, HifzRecordDetail, HifzRosterStudent, LessonSession } from "../../api/types";
import StatusChip from "../../components/ui/StatusChip";
import { useTodayLessons } from "../../hooks/useTodayLessons";
import { countAttendance } from "../../lib/attendance";
import { apiErrorMessage } from "../../lib/errors";
import { todayIso } from "../../lib/localDate";
import { tileLabelKey, useTileColors } from "./AttendanceTile";
import FinishLessonDialog from "./FinishLessonDialog";
import { NARROW_SCREEN as NARROW, SHORT_SCREEN } from "../../lib/media";

type Kind = "hifz" | "repeat";
const GRADES = [100, 90, 80, 70];
const MAX_PAGE = 604;

const hasValue = (c: HifzRecordDetail) => c.score != null || Boolean(c.juz) || c.page_from != null || c.page_to != null || Boolean(c.comment);

/** Hafiz lesson (canvas H1): one student per screen — attendance, memorizing and revision with
 *  page steppers and one-tap grades, «Кийинки» at the bottom; then a summary and «Аяктоо».
 *  Every change saves itself; the full gradebook stays under «Хифз». */
export default function HifzLessonPage() {
  const { entryId: entryParam } = useParams();
  const entryId = Number(entryParam);
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const { lessons } = useTodayLessons();
  const lesson = lessons.find((l) => l.entry.id === entryId);
  const [session, setSession] = useState<LessonSession | null>(null);
  const [roster, setRoster] = useState<HifzRosterStudent[]>([]);
  const [index, setIndex] = useState(0);
  const [summary, setSummary] = useState(false);
  const [finishOpen, setFinishOpen] = useState(false);
  const [openError, setOpenError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState(false);
  const [noteOpen, setNoteOpen] = useState(false);
  const rosterRef = useRef<HifzRosterStudent[]>([]);
  const dirty = useRef(new Set<string>());
  // Cells the teacher emptied: saving them deletes the record, so they go out only when the teacher
  // moves on (Next/Back/finish/leaving), never mid-edit while a field is briefly blank.
  const emptied = useRef(new Set<string>());
  const chain = useRef<Promise<unknown>>(Promise.resolve());
  const timer = useRef<number | null>(null);
  const opened = useRef<number | null>(null);
  const today = todayIso();

  const open = useMutation({
    mutationFn: () => hifzApi.getOrCreateSession(entryId, today),
    onSuccess: (d) => {
      setSession(d.session);
      // Everyone starts «Келди» — but only in a lesson still running: a finished lesson keeps what was saved.
      const r = d.session.teacher_checked_out_at
        ? d.roster
        : d.roster.map((x) => (x.attendance_status ? x : { ...x, attendance_status: "PRESENT" as AttendanceStatus }));
      if (r.some((x, i) => x.attendance_status !== d.roster[i].attendance_status)) dirty.current.add("attendance");
      rosterRef.current = r;
      setRoster(r);
      void queryClient.invalidateQueries({ queryKey: ["journal-sessions", entryId] });
    },
    onError: (err) => setOpenError(apiErrorMessage(err, t("rd.lesson.cant_open"), t)),
  });
  const openMutate = open.mutate;
  useEffect(() => {
    if (!Number.isFinite(entryId) || opened.current === entryId) return;
    opened.current = entryId;
    openMutate();
  }, [entryId, openMutate]);

  // Saves run one after another: two parallel writes of the same row race on the server.
  const flush = useCallback((final: unknown = true) => {
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = null;
    const s = session;
    if (!s) return;
    if (final) {
      emptied.current.forEach((k) => dirty.current.add(k));
      emptied.current.clear();
    }
    if (dirty.current.size === 0) return chain.current;
    const keys = [...dirty.current];
    dirty.current.clear();
    const rows = rosterRef.current;
    chain.current = chain.current.then(async () => {
      try {
        if (keys.includes("attendance")) {
          await hifzApi.putAttendance(
            s.id,
            rows.filter((r) => r.attendance_status).map((r) => ({ student_id: r.student_id, status: r.attendance_status!, comment: r.attendance_comment })),
          );
        }
        for (const key of keys.filter((k) => k !== "attendance")) {
          const [id, kind] = key.split(":");
          const row = rows.find((r) => r.student_id === Number(id));
          if (!row) continue;
          const c = row[kind as Kind];
          await hifzApi.putRecord({
            student_id: row.student_id,
            date: s.date,
            kind: kind === "hifz" ? "HIFZ" : "REPEAT",
            score: c.score,
            juz: c.juz,
            page_from: c.page_from,
            page_to: c.page_to,
            comment: c.comment,
          });
        }
        setSaveError(false);
        return true;
      } catch {
        keys.forEach((k) => dirty.current.add(k));
        setSaveError(true);
        return false;
      }
    });
    return chain.current;
  }, [session]);

  function touch(key: string) {
    dirty.current.add(key);
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => void flush(false), 700);
  }
  useEffect(() => {
    const onHide = () => void flush();
    window.addEventListener("pagehide", onHide);
    return () => {
      window.removeEventListener("pagehide", onHide);
      onHide();
    };
  }, [flush]);

  function update(next: HifzRosterStudent[]) {
    rosterRef.current = next;
    setRoster(next);
  }
  function setStatus(id: number, s: AttendanceStatus) {
    update(rosterRef.current.map((r) => (r.student_id === id ? { ...r, attendance_status: s } : r)));
    touch("attendance");
  }
  function setCell(id: number, kind: Kind, patch: Partial<HifzRecordDetail>) {
    update(rosterRef.current.map((r) => (r.student_id === id ? { ...r, [kind]: { ...r[kind], ...patch } } : r)));
    const cell = rosterRef.current.find((r) => r.student_id === id)![kind];
    const key = `${id}:${kind}`;
    if (hasValue(cell)) {
      emptied.current.delete(key);
      touch(key);
    } else {
      dirty.current.delete(key);
      emptied.current.add(key);
    }
  }

  const checkOut = useMutation({
    mutationFn: async () => {
      // Never close the lesson over marks that did not reach the server.
      const ok = await flush();
      if (ok === false || dirty.current.size > 0) throw new Error("unsaved");
      return hifzApi.checkOut(session!.id);
    },
    onSuccess: (s) => {
      setSession(s);
      setFinishOpen(false);
      void queryClient.invalidateQueries({ queryKey: ["journal-sessions", entryId] });
    },
  });

  const title = lesson ? `${lesson.subject} · ${lesson.group}` : "";
  if (openError)
    return (
      <Box sx={{ maxWidth: 560, mx: { xs: "auto", md: 0 } }}>
        <Alert severity="warning" sx={{ mb: 2 }}>
          {openError}
        </Alert>
        <Button component={Link} to="/today" variant="contained">
          {t("rd.lesson.back_today")}
        </Button>
      </Box>
    );
  if (!session)
    return (
      <Box sx={{ display: "grid", placeItems: "center", py: 8 }}>
        <CircularProgress />
      </Box>
    );

  const counts = countAttendance(roster.map((r) => r.attendance_status));
  if (session.teacher_checked_out_at) {
    return (
      <Box sx={{ maxWidth: 560, mx: "auto", textAlign: "center", pt: 3, display: "flex", flexDirection: "column", gap: 2 }}>
        <Typography variant="h5" component="h1">
          {t("rd.lesson.finished")}
        </Typography>
        <Typography color="text.secondary">{title}</Typography>
        <Button component={Link} to="/today" variant="contained" size="large">
          {t("rd.lesson.back_today")}
        </Button>
        <Button component={Link} to="/hifz-journal" variant="outlined">
          {t("rd.hifz.full_journal")}
        </Button>
      </Box>
    );
  }

  const header = (
    <Box sx={{ display: "flex", alignItems: "center", gap: 1, mb: 1.5 }}>
      <Typography variant="h6" component="h1" sx={{ flex: 1 }}>
        {title}
      </Typography>
      {!summary && roster.length > 0 && (
        <Typography sx={{ fontWeight: 700, color: "text.secondary" }}>{t("rd.hifz.of", { i: index + 1, n: roster.length })}</Typography>
      )}
    </Box>
  );
  const errorBar = saveError && (
    <Alert severity="error" sx={{ mb: 1.5 }} action={<Button color="inherit" size="small" onClick={() => void flush()}>{t("rd.lesson.retry")}</Button>}>
      {t("rd.lesson.save_failed")}
    </Alert>
  );

  if (summary || roster.length === 0) {
    return (
      <Box sx={{ maxWidth: 640, mx: { xs: "auto", md: 0 } }}>
        <Typography variant="h5" component="h1">
          {t("rd.hifz.summary", { group: lesson?.group ?? "" })}
        </Typography>
        <Typography color="text.secondary" sx={{ mb: 2 }}>
          {t("rd.lesson.summary", { present: counts.PRESENT, absent: counts.ABSENT, late: counts.LATE, excused: counts.EXCUSED })}
        </Typography>
        {errorBar}
        <Paper variant="outlined" sx={{ overflow: "hidden", mb: 2 }}>
          {roster.map((r, i) => {
            const parts = [
              r.hifz.score != null || r.hifz.page_from != null ? `${t("rd.hifz.memorize")} ${pagesText(r.hifz)}${r.hifz.score != null ? ` · ${r.hifz.score}` : ""}` : null,
              r.repeat.score != null || r.repeat.page_from != null ? `${t("rd.hifz.repeat")} ${pagesText(r.repeat)}${r.repeat.score != null ? ` · ${r.repeat.score}` : ""}` : null,
            ].filter(Boolean);
            return (
              <ButtonBase
                key={r.student_id}
                onClick={() => {
                  setIndex(i);
                  setSummary(false);
                }}
                sx={{ width: "100%", justifyContent: "flex-start", textAlign: "left", px: 2, py: 1.25, gap: 1.5, borderTop: i ? 1 : 0, borderColor: "divider" }}
              >
                <Box sx={{ flex: 1, minWidth: 0 }}>
                  <Typography sx={{ fontWeight: 600 }}>{r.full_name}</Typography>
                  <Typography variant="body2" color="text.secondary">
                    {parts.length ? parts.join(" · ") : t("rd.hifz.nothing")}
                  </Typography>
                </Box>
                <StatusChip tone={r.attendance_status === "PRESENT" ? "ok" : r.attendance_status === "ABSENT" ? "err" : r.attendance_status === "LATE" ? "warn" : "muted"}>
                  {t(tileLabelKey(r.attendance_status ?? "PRESENT"))}
                </StatusChip>
              </ButtonBase>
            );
          })}
        </Paper>
        <Button variant="contained" size="large" fullWidth onClick={() => { void flush(); setFinishOpen(true); }}>
          {t("rd.lesson.finish")}
        </Button>
        <FinishLessonDialog
          open={finishOpen}
          title={title}
          checkedInAt={session.teacher_checked_in_at}
          roster={roster.map((r) => ({ student_id: r.student_id, full_name: r.full_name, student_number: r.student_number, attendance_status: r.attendance_status, attendance_comment: r.attendance_comment, excuse_reason: r.excuse_reason, score: null }))}
          counts={counts}
          pending={checkOut.isPending}
          error={checkOut.error ? (checkOut.error.message === "unsaved" ? t("rd.lesson.save_failed") : apiErrorMessage(checkOut.error, t("journal.save_failed"), t)) : null}
          onConfirm={() => checkOut.mutate()}
          onClose={() => setFinishOpen(false)}
        />
      </Box>
    );
  }

  const r = roster[index];
  const locked = Boolean(r.excuse_reason);
  const closed = locked || r.attendance_status === "ABSENT" || r.attendance_status === "EXCUSED";
  const last = index === roster.length - 1;

  return (
    <Box sx={{ maxWidth: 560, mx: { xs: "auto", md: 0 } }}>
      {header}
      {errorBar}
      <Paper variant="outlined" sx={{ p: 2, display: "flex", flexDirection: "column", gap: 2 }}>
        <Box sx={{ display: "flex", alignItems: "center", gap: 1.5 }}>
          <Avatar sx={{ bgcolor: "primary.main", color: "primary.contrastText", fontWeight: 700 }}>{r.full_name.charAt(0)}</Avatar>
          <Typography sx={{ fontWeight: 700, fontSize: 17 }}>{r.full_name}</Typography>
        </Box>
        <StatusButtons value={r.attendance_status} locked={locked} onChange={(s) => setStatus(r.student_id, s)} />
        {locked && (
          <Alert severity="info" icon={<LockOutlinedIcon />}>
            {t("rd.lesson.excused_lock", { reason: r.excuse_reason })}
            <br />
            {t("rd.hifz.closed_hint")}
          </Alert>
        )}
        {(["hifz", "repeat"] as Kind[]).map((kind) => (
          <RecordBlock
            key={kind}
            label={kind === "hifz" ? t("rd.hifz.memorize") : t("rd.hifz.repeat")}
            cell={r[kind]}
            closed={closed}
            onChange={(patch) => setCell(r.student_id, kind, patch)}
          />
        ))}
        {noteOpen || r.hifz.comment ? (
          <TextField
            label={t("rd.hifz.note")}
            multiline
            minRows={2}
            value={r.hifz.comment ?? ""}
            disabled={closed}
            onChange={(e) => setCell(r.student_id, "hifz", { comment: e.target.value || null })}
          />
        ) : null}
      </Paper>
      <Box sx={{ display: "flex", gap: 1, mt: 2, position: "sticky", bottom: { xs: "calc(76px + env(safe-area-inset-bottom))", md: 16 }, [SHORT_SCREEN]: { position: "static" } }}>
        {index > 0 ? (
          <Button variant="outlined" sx={{ flex: 1, bgcolor: "background.paper" }} onClick={() => { void flush(); setIndex(index - 1); }}>
            {t("rd.hifz.prev")}
          </Button>
        ) : (
          <Button variant="outlined" sx={{ flex: 1, bgcolor: "background.paper" }} disabled={closed} onClick={() => setNoteOpen(true)}>
            {t("rd.hifz.note")}
          </Button>
        )}
        <Button
          variant="contained"
          size="large"
          sx={{ flex: 2 }}
          onClick={() => {
            void flush();
            setNoteOpen(false);
            if (last) setSummary(true);
            else setIndex(index + 1);
          }}
        >
          {last ? t("rd.hifz.to_summary") : t("rd.hifz.next")}
        </Button>
      </Box>
    </Box>
  );
}

function pagesText(c: HifzRecordDetail): string {
  const juz = c.juz ? `${c.juz}:` : "";
  if (c.page_from == null && c.page_to == null) return juz;
  return `${juz}${c.page_from ?? ""}${c.page_to != null && c.page_to !== c.page_from ? `–${c.page_to}` : ""}`;
}

function StatusButtons({ value, locked, onChange }: { value: AttendanceStatus | null; locked: boolean; onChange: (s: AttendanceStatus) => void }) {
  const { t } = useTranslation();
  const colors = useTileColors();
  return (
    <Box sx={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 0.75 }}>
      {(["PRESENT", "ABSENT", "LATE", "EXCUSED"] as AttendanceStatus[]).map((s) => {
        const on = (value ?? "PRESENT") === s;
        const c = colors(s);
        return (
          <Button
            key={s}
            disabled={locked && !on}
            aria-pressed={on}
            onClick={() => !locked && onChange(s)}
            sx={{
              minHeight: 48,
              px: 0.5,
              fontSize: 13,
              bgcolor: on ? c.bg : "background.paper",
              color: on ? c.fg : "text.primary",
              border: 1.5,
              borderColor: on ? (s === "PRESENT" ? "text.primary" : c.bg) : "divider",
              "&:hover": { bgcolor: on ? c.bg : "action.hover" },
              "&.Mui-disabled": { color: on ? c.fg : undefined },
            }}
          >
            {t(tileLabelKey(s))}
          </Button>
        );
      })}
    </Box>
  );
}

function RecordBlock({
  label,
  cell,
  closed,
  onChange,
}: {
  label: string;
  cell: HifzRecordDetail;
  closed: boolean;
  onChange: (patch: Partial<HifzRecordDetail>) => void;
}) {
  const { t } = useTranslation();
  const to = cell.page_to ?? cell.page_from;
  function step(delta: number) {
    const from = cell.page_from ?? 1;
    const next = Math.min(MAX_PAGE, Math.max(from, (to ?? from) + delta));
    onChange({ page_from: from, page_to: next });
  }
  const num = (v: string) => (v === "" ? null : Math.min(MAX_PAGE, Math.max(1, Number(v))));
  return (
    <Box sx={{ borderTop: 1, borderColor: "divider", pt: 1.5, opacity: closed ? 0.6 : 1 }}>
      <Box sx={{ display: "flex", alignItems: "baseline", gap: 1, mb: 1 }}>
        <Typography sx={{ fontWeight: 700, flex: 1 }}>{label}</Typography>
        {closed && <Typography variant="body2" color="text.secondary">{t("rd.hifz.closed")}</Typography>}
      </Box>
      {/* Narrow phones (≤360 px): juz gets its own row so the page fields keep readable labels. */}
      <Box sx={{ display: "grid", gridTemplateColumns: "72px 1fr", gap: 1, alignItems: "center", mb: 1, [NARROW]: { gridTemplateColumns: "1fr" } }}>
        <TextField
          size="small"
          label={t("rd.hifz.juz")}
          value={cell.juz ?? ""}
          disabled={closed}
          onChange={(e) => onChange({ juz: e.target.value.replace(/[^\d–-]/g, "").slice(0, 7) || null })}
          slotProps={{ htmlInput: { inputMode: "numeric" } }}
        />
        <Box sx={{ display: "flex", alignItems: "center", gap: 0.75 }}>
          <IconButton aria-label={t("rd.hifz.less")} disabled={closed} onClick={() => step(-1)} sx={{ border: 1, borderColor: "divider", borderRadius: "12px" }}>
            −
          </IconButton>
          <TextField
            size="small"
            label={t("rd.hifz.page_from")}
            value={cell.page_from ?? ""}
            disabled={closed}
            onChange={(e) => onChange({ page_from: num(e.target.value) })}
            slotProps={{ htmlInput: { inputMode: "numeric" } }}
            sx={{ flex: 1 }}
          />
          <TextField
            size="small"
            label={t("rd.hifz.page_to")}
            value={cell.page_to ?? ""}
            disabled={closed}
            onChange={(e) => onChange({ page_to: num(e.target.value) })}
            slotProps={{ htmlInput: { inputMode: "numeric" } }}
            sx={{ flex: 1 }}
          />
          <IconButton aria-label={t("rd.hifz.more")} disabled={closed} onClick={() => step(1)} sx={{ border: 1, borderColor: "divider", borderRadius: "12px" }}>
            +
          </IconButton>
        </Box>
      </Box>
      <Box sx={{ display: "flex", gap: 0.75, [NARROW]: { flexWrap: "wrap" } }}>
        {GRADES.map((g) => (
          <Button key={g} disabled={closed} variant={cell.score === g ? "contained" : "outlined"} onClick={() => onChange({ score: cell.score === g ? null : g })} sx={{ minWidth: 0, px: 0, flex: 1 }}>
            {g}
          </Button>
        ))}
        <TextField
          size="small"
          placeholder={t("rd.sheet.other")}
          disabled={closed}
          value={cell.score != null && !GRADES.includes(cell.score) ? cell.score : ""}
          onChange={(e) => onChange({ score: e.target.value === "" ? null : Math.min(100, Math.max(0, Number(e.target.value))) })}
          slotProps={{ htmlInput: { inputMode: "numeric", "aria-label": t("rd.sheet.other") } }}
          sx={{ flex: 1, minWidth: 0, "& .MuiOutlinedInput-root": { minHeight: 48 }, "& input": { px: 0.5, textAlign: "center" }, [NARROW]: { flexBasis: "100%" } }}
        />
      </Box>
    </Box>
  );
}
