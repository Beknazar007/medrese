import RefreshIcon from "@mui/icons-material/Refresh";
import { Alert, Button } from "@mui/material";
import { useTranslation } from "react-i18next";

interface Props {
  onRetry: () => void;
  /** Text instead of the generic "could not load data". */
  message?: string;
}

/** A failed load, said as a failure — not as "no data", which a user would take for the real answer. */
export default function LoadErrorAlert({ onRetry, message }: Props) {
  const { t } = useTranslation();
  return (
    <Alert
      severity="error"
      // On a narrow phone the button drops under the text instead of pushing the page sideways.
      sx={{
        flexWrap: "wrap",
        "& .MuiAlert-message": { flex: "1 1 180px", minWidth: 0 },
        "& .MuiAlert-action": { ml: "auto", mr: 0, pl: 1, alignItems: "center" },
      }}
      action={
        <Button color="inherit" variant="outlined" startIcon={<RefreshIcon />} onClick={onRetry} sx={{ minHeight: 44 }}>
          {t("common.retry")}
        </Button>
      }
    >
      {message ?? t("errors.load_failed")}
    </Alert>
  );
}
