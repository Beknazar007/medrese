import { Alert, Box, TextField, ToggleButton, ToggleButtonGroup } from "@mui/material";
import { useTranslation } from "react-i18next";
import type { Semester } from "../../api/types";
import { NARROW_SCREEN } from "../../lib/media";
import { PERIODS, type useMonitoringPeriod } from "./period";

type PeriodState = ReturnType<typeof useMonitoringPeriod>;

/** Period buttons of both monitoring screens; «Мөөнөт» adds two date fields limited to the semester. */
export default function PeriodControls({ state, semester }: { state: PeriodState; semester: Semester | null }) {
  const { t } = useTranslation();
  const { period, range, reversed, setPeriod, setDates } = state;
  return (
    <>
      <ToggleButtonGroup
        exclusive
        fullWidth
        value={period}
        onChange={(_e, v) => v && setPeriod(v)}
        sx={{ mb: 1, "& .MuiToggleButton-root": { px: 0.5, [NARROW_SCREEN]: { fontSize: 12 } } }}
      >
        {PERIODS.map((p) => (
          <ToggleButton key={p} value={p}>
            {t(`rd.mon.${p}`)}
          </ToggleButton>
        ))}
      </ToggleButtonGroup>
      {period === "custom" && (
        <Box sx={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 1, mb: 1, maxWidth: 420 }}>
          <TextField
            type="date"
            size="small"
            label={t("monitoring.range_from")}
            value={range.from}
            onChange={(e) => e.target.value && setDates(e.target.value, range.to)}
            slotProps={{ inputLabel: { shrink: true }, htmlInput: { min: semester?.start_date, max: semester?.end_date } }}
          />
          <TextField
            type="date"
            size="small"
            label={t("monitoring.range_to")}
            value={range.to}
            onChange={(e) => e.target.value && setDates(range.from, e.target.value)}
            slotProps={{ inputLabel: { shrink: true }, htmlInput: { min: semester?.start_date, max: semester?.end_date } }}
          />
        </Box>
      )}
      {reversed && (
        <Alert severity="warning" sx={{ mb: 1 }}>
          {t("rd.mon.range_reversed")}
        </Alert>
      )}
    </>
  );
}
