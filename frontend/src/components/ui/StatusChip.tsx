import { Box, useTheme } from "@mui/material";
import type { ReactNode } from "react";
import { PLAQUE, type PlaqueTone } from "../../lib/palette";

/** Small rounded status label from the design kit: always a word, colour only supports it. */
export default function StatusChip({
  tone,
  icon,
  children,
}: {
  tone: PlaqueTone | "primary";
  icon?: ReactNode;
  children: ReactNode;
}) {
  const theme = useTheme();
  const p = PLAQUE[theme.palette.mode];
  const colors =
    tone === "primary"
      ? { bg: theme.palette.primary.main, fg: theme.palette.primary.contrastText }
      : p[tone];
  return (
    <Box
      component="span"
      sx={{
        display: "inline-flex",
        alignItems: "center",
        gap: 0.5,
        height: 26,
        px: 1.25,
        borderRadius: "13px",
        bgcolor: colors.bg,
        color: colors.fg,
        fontSize: 12,
        fontWeight: 700,
        whiteSpace: "nowrap",
      }}
    >
      {icon}
      {children}
    </Box>
  );
}
