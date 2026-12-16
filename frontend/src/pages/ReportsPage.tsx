import CheckIcon from "@mui/icons-material/Check";
import DescriptionOutlinedIcon from "@mui/icons-material/DescriptionOutlined";
import { Alert, Box, Button, Chip, LinearProgress, Paper, TextField, Typography } from "@mui/material";
import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { reportsApi } from "../api/entities";
import PageHeader from "../components/ui/PageHeader";
import StatusChip from "../components/ui/StatusChip";
import { useGroups, useSemesters } from "../hooks/useReferenceData";
import { apiErrorMessage } from "../lib/errors";
import { formatDate, isoOf, todayIso } from "../lib/localDate";

type Preset = "this_week" | "last_week" | "this_month" | "semester" | "other";

function mondayOf(d: Date): Date {
  const x = new Date(d);
  const dow = x.getDay() === 0 ? 7 : x.getDay();
  x.setDate(x.getDate() - (dow - 1));
  return x;
}

/** «Отчёттор» (canvas R-Phone): period and group as chips, one button, then open or share the file.
 *  Typing dates by hand only under «Башка…». */
export default function ReportsPage() {
  const { t } = useTranslation();
  const { data: semesters } = useSemesters();
  const { data: groups } = useGroups();
  const semester = semesters?.find((s) => s.is_active) ?? null;
  const [preset, setPreset] = useState<Preset>("this_week");
  const [custom, setCustom] = useState({ from: todayIso(), to: todayIso() });
  const [groupId, setGroupId] = useState<number | null>(null);
  const [file, setFile] = useState<File | null>(null);

  function range(): { from: string; to: string } {
    const today = new Date();
    const mon = mondayOf(today);
    if (preset === "this_week") return { from: isoOf(mon), to: todayIso() };
    if (preset === "last_week") {
      const prevMon = new Date(mon);
      prevMon.setDate(mon.getDate() - 7);
      const prevSun = new Date(mon);
      prevSun.setDate(mon.getDate() - 1);
      return { from: isoOf(prevMon), to: isoOf(prevSun) };
    }
    if (preset === "this_month") return { from: isoOf(new Date(today.getFullYear(), today.getMonth(), 1)), to: todayIso() };
    if (preset === "semester" && semester) {
      const end = semester.end_date < todayIso() ? semester.end_date : todayIso();
      return { from: semester.start_date, to: end };
    }
    return custom;
  }
  const r = range();

  const make = useMutation({
    mutationFn: () =>
      reportsApi.weekly({ semester_id: semester!.id, date_from: r.from, date_to: r.to, ...(groupId ? { group_id: groupId } : {}) }),
    onSuccess: (blob) => {
      const groupName = groupId ? groups?.find((g) => g.id === groupId)?.name : null;
      const name = `${t("rd.reports.attendance_title")}${groupName ? `_${groupName}` : ""}_${formatDate(r.from)}–${formatDate(r.to)}.xlsx`.replace(/\s+/g, "_");
      setFile(new File([blob], name, { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
    },
  });

  function openFile() {
    if (!file) return;
    const url = URL.createObjectURL(file);
    const a = document.createElement("a");
    a.href = url;
    a.download = file.name;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
  }
  const canShare = Boolean(file && typeof navigator.canShare === "function" && navigator.canShare({ files: [file] }));

  const presets: Preset[] = ["this_week", "last_week", "this_month", "semester", "other"];

  return (
    <Box sx={{ maxWidth: 640, mx: { xs: "auto", md: 0 } }}>
      <PageHeader title={t("rd.reports.title")} />
      <Paper variant="outlined" sx={{ p: 2, mb: 2, display: "flex", gap: 1.5 }}>
        <DescriptionOutlinedIcon sx={{ color: "primary.main", mt: 0.25 }} />
        <Box sx={{ flex: 1 }}>
          <Typography sx={{ fontWeight: 700 }}>{t("rd.reports.attendance_title")}</Typography>
          <Typography variant="body2" color="text.secondary">
            {t("rd.reports.attendance_text")}
          </Typography>
        </Box>
      </Paper>

      {file ? (
        <Box sx={{ display: "flex", flexDirection: "column", gap: 1.5 }}>
          <Alert severity="success" icon={<CheckIcon />}>
            {t("rd.reports.ready")}
          </Alert>
          <Paper variant="outlined" sx={{ p: 2 }}>
            <Typography sx={{ fontWeight: 600, overflowWrap: "anywhere" }}>{file.name}</Typography>
            <Typography variant="body2" color="text.secondary">
              {t("rd.reports.size", { kb: Math.max(1, Math.round(file.size / 1024)) })}
            </Typography>
          </Paper>
          <Box sx={{ display: "flex", gap: 1 }}>
            <Button variant="contained" size="large" onClick={openFile} sx={{ flex: 1 }}>
              {t("rd.reports.open")}
            </Button>
            {canShare && (
              <Button
                variant="outlined"
                size="large"
                sx={{ flex: 1 }}
                onClick={() => void navigator.share({ files: [file], title: file.name }).catch(() => {})}
              >
                {t("rd.reports.share")}
              </Button>
            )}
          </Box>
          <Button onClick={() => setFile(null)}>{t("rd.reports.again")}</Button>
        </Box>
      ) : (
        <Box sx={{ display: "flex", flexDirection: "column", gap: 2 }}>
          <Box>
            <Typography variant="overline" component="h2" color="text.secondary" sx={{ display: "block", mb: 0.75 }}>
              {t("rd.reports.period")}
            </Typography>
            <Box sx={{ display: "flex", gap: 1, flexWrap: "wrap" }}>
              {presets.map((p) => (
                <Chip
                  key={p}
                  clickable
                  label={`${preset === p ? "✓ " : ""}${t(`rd.reports.${p}`)}`}
                  color={preset === p ? "primary" : "default"}
                  variant={preset === p ? "filled" : "outlined"}
                  onClick={() => setPreset(p)}
                  aria-pressed={preset === p}
                />
              ))}
            </Box>
            {preset === "other" && (
              <Box sx={{ display: "flex", gap: 1, mt: 1.5 }}>
                <TextField type="date" label={t("rd.reports.from")} value={custom.from} onChange={(e) => setCustom({ ...custom, from: e.target.value })} slotProps={{ inputLabel: { shrink: true } }} fullWidth />
                <TextField type="date" label={t("rd.reports.to")} value={custom.to} onChange={(e) => setCustom({ ...custom, to: e.target.value })} slotProps={{ inputLabel: { shrink: true } }} fullWidth />
              </Box>
            )}
            <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
              {formatDate(r.from)} – {formatDate(r.to)}
              {semester ? ` · ${semester.name}` : ""}
            </Typography>
          </Box>
          <Box>
            <Typography variant="overline" component="h2" color="text.secondary" sx={{ display: "block", mb: 0.75 }}>
              {t("rd.reports.group")}
            </Typography>
            <Box sx={{ display: "flex", gap: 1, flexWrap: "wrap" }}>
              <Chip
                clickable
                label={`${groupId == null ? "✓ " : ""}${t("rd.reports.all_groups")} · ${groups?.length ?? 0}`}
                color={groupId == null ? "primary" : "default"}
                variant={groupId == null ? "filled" : "outlined"}
                onClick={() => setGroupId(null)}
              />
              {(groups ?? []).map((g) => (
                <Chip
                  key={g.id}
                  clickable
                  label={`${groupId === g.id ? "✓ " : ""}${g.name}`}
                  color={groupId === g.id ? "primary" : "default"}
                  variant={groupId === g.id ? "filled" : "outlined"}
                  onClick={() => setGroupId(g.id)}
                />
              ))}
            </Box>
          </Box>
          {make.isPending && (
            <Box>
              <StatusChip tone="info">{t("rd.reports.preparing")}</StatusChip>
              <LinearProgress sx={{ mt: 1, borderRadius: 2 }} />
            </Box>
          )}
          {make.error && <Alert severity="error">{apiErrorMessage(make.error, t("rd.reports.failed"), t)}</Alert>}
          <Button variant="contained" size="large" disabled={!semester || make.isPending || r.from > r.to} onClick={() => make.mutate()}>
            {t("rd.reports.download")}
          </Button>
          <Typography variant="body2" color="text.secondary">
            {t("rd.reports.dean_note")}
          </Typography>
        </Box>
      )}
    </Box>
  );
}
