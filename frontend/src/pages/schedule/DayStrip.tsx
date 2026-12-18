import { Box, ButtonBase, Typography } from "@mui/material";
import { useTranslation } from "react-i18next";

/** Monday–Saturday (Sunday only when it has lessons) as a strip of buttons; today is blue
 *  (canvas T3/S1). `dates` adds the day of month under each name when a week is shown. */
export default function DayStrip({
  days,
  value,
  onChange,
  today,
  dates,
  busy,
}: {
  days: number[];
  value: number;
  onChange: (d: number) => void;
  today: number;
  dates?: Record<number, number>;
  busy?: Set<number>;
}) {
  const { t } = useTranslation();
  return (
    <Box role="tablist" sx={{ display: "grid", gridTemplateColumns: `repeat(${days.length}, 1fr)`, gap: 0.75, mb: 2 }}>
      {days.map((d) => {
        const on = d === value;
        const isToday = d === today;
        return (
          <ButtonBase
            key={d}
            role="tab"
            aria-label={t(`days.${d}`)}
            aria-selected={on}
            onClick={() => onChange(d)}
            sx={{
              flexDirection: "column",
              minHeight: 56,
              borderRadius: "12px",
              border: 1.5,
              borderColor: on ? "primary.main" : "divider",
              bgcolor: on ? "primary.main" : "background.paper",
              color: on ? "primary.contrastText" : "text.primary",
            }}
          >
            <Typography component="span" sx={{ fontSize: 12, fontWeight: 600, color: on ? "inherit" : isToday ? "primary.main" : "text.secondary" }}>
              {t(`days.${d}`)}
            </Typography>
            <Typography component="span" sx={{ fontSize: 16, fontWeight: 700 }}>
              {dates ? dates[d] : busy?.has(d) ? "•" : " "}
            </Typography>
          </ButtonBase>
        );
      })}
    </Box>
  );
}
