import { Box, Typography } from "@mui/material";
import type { ReactNode } from "react";

/** Page title block of the redesign: an optional small line above (date, context), the title and
 *  one optional control on the right (semester chip, «+ Кошуу» on the computer). */
export default function PageHeader({
  title,
  overline,
  subtitle,
  action,
}: {
  title: ReactNode;
  overline?: ReactNode;
  subtitle?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <Box sx={{ display: "flex", alignItems: "flex-end", gap: 2, mb: 2.5, flexWrap: "wrap" }}>
      <Box sx={{ flex: 1, minWidth: 0 }}>
        {overline && (
          <Typography variant="body2" color="text.secondary" sx={{ fontWeight: 500, mb: 0.25 }}>
            {overline}
          </Typography>
        )}
        <Typography variant="h5" component="h1">
          {title}
        </Typography>
        {subtitle && (
          <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
            {subtitle}
          </Typography>
        )}
      </Box>
      {action}
    </Box>
  );
}
