import { Alert } from "@mui/material";
import { useTranslation } from "react-i18next";

/** A dean who heads no department: the server refuses school-wide figures, say why instead of "no data". */
export default function NoDepartmentAlert() {
  const { t } = useTranslation();
  return <Alert severity="warning">{t("errors.no_department")}</Alert>;
}
