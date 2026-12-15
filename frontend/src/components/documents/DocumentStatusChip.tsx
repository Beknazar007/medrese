import { Chip, useTheme } from "@mui/material";
import { useTranslation } from "react-i18next";
import { documentStatusColors, type DocumentMark } from "../../lib/palette";

/** "Expiring soon" / "Expired" / "Missing" — the same look in the card, the summary and the list. */
export default function DocumentStatusChip({ mark }: { mark: DocumentMark }) {
  const { t } = useTranslation();
  const theme = useTheme();
  return (
    <Chip
      size="small"
      label={t(`documents.status_${mark}`)}
      sx={{ ...documentStatusColors(theme.palette.mode)[mark], fontWeight: 500 }}
    />
  );
}
