import LockOutlinedIcon from "@mui/icons-material/LockOutlined";
import { Box, ButtonBase, TextField, ToggleButton, ToggleButtonGroup, Typography, useTheme } from "@mui/material";
import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import type { AttendanceStatus, RosterStudent } from "../../api/types";
import { STATUS_ON, STATUS_SOLID, type AttendanceKey } from "../../lib/palette";

const KEY: Record<AttendanceStatus, AttendanceKey> = { PRESENT: "present", ABSENT: "absent", LATE: "late", EXCUSED: "excused" };

/** Word for a status on tiles and buttons (rd.tile.*): Russian uses the short words agreed 16.12. */
export const tileLabelKey = (s: AttendanceStatus) => `rd.tile.${KEY[s]}`;

/** Colours of a status tile. «Келди» is the quiet default: card colour with a thin border. */
export function useTileColors() {
  const theme = useTheme();
  return (s: AttendanceStatus | null) => {
    if (!s || s === "PRESENT")
      return { bg: theme.palette.background.paper, fg: theme.palette.text.primary, border: theme.palette.divider };
    return { bg: STATUS_SOLID[KEY[s]], fg: STATUS_ON[KEY[s]], border: "transparent" };
  };
}

const LONG_PRESS_MS = 450;

/** Phone tile (canvas T2): first letter, name, status word. Tap = next status, long press = sheet. */
export function AttendanceTile({
  row,
  onTap,
  onLongPress,
}: {
  row: RosterStudent;
  onTap: () => void;
  onLongPress: () => void;
}) {
  const { t } = useTranslation();
  const colors = useTileColors();
  const c = colors(row.attendance_status);
  const timer = useRef<number | null>(null);
  const fired = useRef(false);
  const name = givenOrFirst(row.full_name);
  const status = row.attendance_status ?? "PRESENT";
  const locked = Boolean(row.excuse_reason);

  function start() {
    fired.current = false;
    timer.current = window.setTimeout(() => {
      fired.current = true;
      onLongPress();
    }, LONG_PRESS_MS);
  }
  function cancel() {
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = null;
  }

  return (
    <ButtonBase
      aria-label={`${row.full_name}: ${t(tileLabelKey(status))}`}
      onPointerDown={start}
      onPointerUp={cancel}
      onPointerLeave={cancel}
      onPointerCancel={cancel}
      onContextMenu={(e) => {
        e.preventDefault();
        if (!fired.current) onLongPress();
        fired.current = true;
      }}
      onClick={() => {
        if (fired.current) return;
        onTap();
      }}
      sx={{
        height: 88,
        borderRadius: "14px",
        bgcolor: c.bg,
        color: c.fg,
        border: 1,
        borderColor: c.border,
        display: "flex",
        flexDirection: "column",
        gap: 0.25,
        px: 0.5,
        userSelect: "none",
        WebkitUserSelect: "none",
        WebkitTouchCallout: "none",
        transition: "background-color .12s",
      }}
    >
      <Typography component="span" sx={{ fontSize: 20, fontWeight: 700, lineHeight: 1.1 }}>
        {name.charAt(0)}
      </Typography>
      <Typography component="span" noWrap sx={{ fontSize: 12, fontWeight: 600, maxWidth: "100%" }}>
        {name}
      </Typography>
      <Typography component="span" noWrap sx={{ fontSize: 11, fontWeight: 700, maxWidth: "100%", display: "flex", alignItems: "center", gap: 0.25 }}>
        {locked && <LockOutlinedIcon sx={{ fontSize: 12 }} />}
        {t(tileLabelKey(status))}
      </Typography>
    </ButtonBase>
  );
}

/** Computer row (canvas D-Teacher): name, segmented status with key numbers, grade on an exam. */
export function DeskRow({
  row,
  index,
  focused,
  isExam,
  onFocus,
  onStatus,
  onScore,
  onOpen,
}: {
  row: RosterStudent;
  index: number;
  focused: boolean;
  isExam: boolean;
  onFocus: () => void;
  onStatus: (s: AttendanceStatus) => void;
  onScore: (v: number | null) => void;
  onOpen: () => void;
}) {
  const { t } = useTranslation();
  const colors = useTileColors();
  const ref = useRef<HTMLDivElement>(null);
  const locked = Boolean(row.excuse_reason);
  useEffect(() => {
    if (focused && document.activeElement?.tagName !== "INPUT") ref.current?.scrollIntoView({ block: "nearest" });
  }, [focused]);
  return (
    <Box
      ref={ref}
      onClick={onFocus}
      sx={{
        display: "flex",
        alignItems: "center",
        gap: 2,
        px: 2,
        py: 1,
        borderTop: index === 0 ? 0 : 1,
        borderColor: "divider",
        bgcolor: focused ? "action.hover" : undefined,
        boxShadow: focused ? (th) => `inset 3px 0 0 ${th.palette.primary.main}` : undefined,
      }}
    >
      <Typography sx={{ width: 28, color: "text.secondary", fontVariantNumeric: "tabular-nums" }}>{index + 1}</Typography>
      <ButtonBase onClick={onOpen} sx={{ flex: 1, minWidth: 0, justifyContent: "flex-start", minHeight: 44, borderRadius: 1 }}>
        <Box sx={{ textAlign: "left", minWidth: 0 }}>
          <Typography sx={{ fontWeight: 600 }} noWrap>
            {row.full_name}
          </Typography>
          {locked && (
            <Typography variant="caption" color="text.secondary" sx={{ display: "flex", alignItems: "center", gap: 0.5 }}>
              <LockOutlinedIcon sx={{ fontSize: 13 }} />
              {t("rd.lesson.excused_lock", { reason: row.excuse_reason })}
            </Typography>
          )}
        </Box>
      </ButtonBase>
      <ToggleButtonGroup
        exclusive
        size="small"
        value={row.attendance_status ?? "PRESENT"}
        disabled={locked}
        onChange={(_e, v) => v && onStatus(v)}
        aria-label={row.full_name}
      >
        {(["PRESENT", "ABSENT", "LATE", "EXCUSED"] as AttendanceStatus[]).map((s, i) => {
          const c = colors(s);
          return (
            <ToggleButton
              key={s}
              value={s}
              sx={{
                px: 1.5,
                "&.Mui-selected, &.Mui-selected:hover": s === "PRESENT" ? {} : { bgcolor: c.bg, color: c.fg },
              }}
            >
              <Box component="span" sx={{ opacity: 0.6, mr: 0.75, fontSize: 12 }}>
                {i + 1}
              </Box>
              {t(tileLabelKey(s))}
            </ToggleButton>
          );
        })}
      </ToggleButtonGroup>
      {isExam && (
        <TextField
          size="small"
          type="number"
          label={t("rd.sheet.grade")}
          value={row.score ?? ""}
          onChange={(e) => {
            const v = e.target.value === "" ? null : Math.max(0, Math.min(100, Number(e.target.value)));
            onScore(v);
          }}
          slotProps={{ htmlInput: { min: 0, max: 100, inputMode: "numeric" } }}
          sx={{ width: 96 }}
        />
      )}
    </Box>
  );
}

function givenOrFirst(full: string): string {
  const parts = full.trim().split(/\s+/);
  return parts.length >= 2 ? parts[1] : parts[0] ?? "";
}
