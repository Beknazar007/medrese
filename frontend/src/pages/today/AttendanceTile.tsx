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

/** The marks a teacher actually sets: «Келди» is everyone's default, so it needs no button (decision 19.12). */
export const MARKS: AttendanceStatus[] = ["ABSENT", "LATE", "EXCUSED"];

/** One student per row, all marks visible at once — one tap, no cycling (decision 19.12: the earlier
 *  one-tap list was faster than tiles). Tapping the chosen mark again returns the student to «Келди».
 *  Phone: name above, three wide buttons below; computer: one line with key numbers. */
export function AttendanceRow({
  row,
  index,
  desk,
  focused = false,
  isExam,
  onFocus,
  onStatus,
  onScore,
  onOpen,
}: {
  row: RosterStudent;
  index: number;
  desk: boolean;
  focused?: boolean;
  isExam: boolean;
  onFocus?: () => void;
  onStatus: (s: AttendanceStatus) => void;
  onScore: (v: number | null) => void;
  onOpen: () => void;
}) {
  const { t } = useTranslation();
  const colors = useTileColors();
  const ref = useRef<HTMLDivElement>(null);
  const locked = Boolean(row.excuse_reason);
  const status = row.attendance_status ?? "PRESENT";
  useEffect(() => {
    if (focused && document.activeElement?.tagName !== "INPUT") ref.current?.scrollIntoView({ block: "nearest" });
  }, [focused]);

  const marks = (
    <ToggleButtonGroup
      exclusive
      fullWidth={!desk}
      size={desk ? "small" : "medium"}
      value={status === "PRESENT" ? null : status}
      disabled={locked}
      onChange={(_e, v: AttendanceStatus | null) => onStatus(v ?? "PRESENT")}
      aria-label={row.full_name}
    >
      {MARKS.map((s, i) => {
        const c = colors(s);
        return (
          <ToggleButton
            key={s}
            value={s}
            sx={{
              px: desk ? 1.5 : 0.5,
              minHeight: desk ? undefined : 44,
              fontWeight: 600,
              textTransform: "none",
              "&.Mui-selected, &.Mui-selected:hover": { bgcolor: c.bg, color: c.fg },
            }}
          >
            {desk && (
              <Box component="span" sx={{ opacity: 0.6, mr: 0.75, fontSize: 12 }}>
                {i + 1}
              </Box>
            )}
            {t(tileLabelKey(s))}
          </ToggleButton>
        );
      })}
    </ToggleButtonGroup>
  );

  const name = (
    <ButtonBase onClick={onOpen} sx={{ flex: 1, minWidth: 0, justifyContent: "flex-start", minHeight: 40, borderRadius: 1 }}>
      <Box sx={{ textAlign: "left", minWidth: 0 }}>
        <Typography sx={{ fontWeight: 600, overflowWrap: "anywhere" }} noWrap={desk}>
          {row.full_name}
        </Typography>
        {locked ? (
          <Typography variant="caption" color="text.secondary" sx={{ display: "flex", alignItems: "center", gap: 0.5 }}>
            <LockOutlinedIcon sx={{ fontSize: 13 }} />
            {t("rd.lesson.excused_lock", { reason: row.excuse_reason })}
          </Typography>
        ) : (
          !desk && (
            <Typography variant="caption" sx={{ fontWeight: 600, color: status === "PRESENT" ? "success.main" : "text.secondary" }}>
              {t(tileLabelKey(status))}
            </Typography>
          )
        )}
      </Box>
    </ButtonBase>
  );

  const score = isExam && (
    <TextField
      size="small"
      type="number"
      label={t("rd.sheet.grade")}
      value={row.score ?? ""}
      onChange={(e) => onScore(e.target.value === "" ? null : Math.max(0, Math.min(100, Number(e.target.value))))}
      slotProps={{ htmlInput: { min: 0, max: 100, inputMode: "numeric" } }}
      sx={{ width: 96, flexShrink: 0 }}
    />
  );

  return (
    <Box
      ref={ref}
      onClick={onFocus}
      sx={{
        px: 2,
        py: 1,
        borderTop: index === 0 ? 0 : 1,
        borderColor: "divider",
        bgcolor: focused ? "action.hover" : undefined,
        boxShadow: focused ? (th) => `inset 3px 0 0 ${th.palette.primary.main}` : undefined,
        ...(desk ? { display: "flex", alignItems: "center", gap: 2 } : {}),
      }}
    >
      {desk ? (
        <>
          <Typography sx={{ width: 28, color: "text.secondary", fontVariantNumeric: "tabular-nums" }}>{index + 1}</Typography>
          {name}
          {marks}
          {score}
        </>
      ) : (
        <>
          <Box sx={{ display: "flex", alignItems: "center", gap: 1, mb: 0.75 }}>
            <Typography sx={{ width: 22, color: "text.secondary", fontVariantNumeric: "tabular-nums", flexShrink: 0 }}>{index + 1}</Typography>
            {name}
            {score}
          </Box>
          {marks}
        </>
      )}
    </Box>
  );
}
