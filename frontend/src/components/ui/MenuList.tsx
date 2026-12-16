import ChevronRightIcon from "@mui/icons-material/ChevronRight";
import { Box, ButtonBase, Paper, Typography } from "@mui/material";
import type { ReactNode } from "react";
import { Link } from "react-router-dom";

export interface MenuRow {
  label: ReactNode;
  hint?: ReactNode;
  icon?: ReactNode;
  to?: string;
  onClick?: () => void;
  /** Small number on the right (e.g. how many excuses wait). */
  count?: number;
  danger?: boolean;
}

/** A captioned card of full-width rows with «›» — the «Дагы», «Окуу», «Жөндөөлөр» lists. */
export default function MenuList({ caption, rows }: { caption?: ReactNode; rows: MenuRow[] }) {
  if (rows.length === 0) return null;
  return (
    <Box sx={{ mb: 2.5 }}>
      {caption && (
        <Typography variant="overline" component="h2" color="text.secondary" sx={{ display: "block", px: 0.5, mb: 0.75 }}>
          {caption}
        </Typography>
      )}
      <Paper variant="outlined" sx={{ overflow: "hidden" }}>
        {rows.map((row, i) => {
          const inner = (
            <>
              {row.icon && <Box sx={{ color: row.danger ? "error.main" : "text.secondary", display: "flex" }}>{row.icon}</Box>}
              <Box sx={{ flex: 1, minWidth: 0, textAlign: "left" }}>
                <Typography sx={{ fontWeight: 600, color: row.danger ? "error.main" : "text.primary" }}>{row.label}</Typography>
                {row.hint && (
                  <Typography variant="body2" color="text.secondary">
                    {row.hint}
                  </Typography>
                )}
              </Box>
              {row.count != null && row.count > 0 && (
                <Typography sx={{ fontWeight: 700, color: "text.secondary" }}>{row.count}</Typography>
              )}
              {row.to && <ChevronRightIcon sx={{ color: "text.secondary" }} />}
            </>
          );
          const sx = {
            width: "100%",
            minHeight: 56,
            px: 2,
            py: 1,
            gap: 1.5,
            justifyContent: "flex-start",
            borderTop: i === 0 ? 0 : 1,
            borderColor: "divider",
            "&:hover": { bgcolor: "action.hover" },
          } as const;
          return row.to ? (
            <ButtonBase key={i} component={Link} to={row.to} sx={sx}>
              {inner}
            </ButtonBase>
          ) : (
            <ButtonBase key={i} onClick={row.onClick} sx={sx}>
              {inner}
            </ButtonBase>
          );
        })}
      </Paper>
    </Box>
  );
}
