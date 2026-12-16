import { Box } from "@mui/material";
import { useTranslation } from "react-i18next";
import MenuList from "../../components/ui/MenuList";
import PageHeader from "../../components/ui/PageHeader";
import { useAuth } from "../../context/AuthContext";
import MeSection from "./MeSection";
import { settingsRows } from "./hubRows";

export default function SettingsPage() {
  const { t } = useTranslation();
  const { user } = useAuth();
  return (
    <Box sx={{ maxWidth: 720, mx: { xs: "auto", md: 0 } }}>
      <PageHeader title={t("rd.nav.settings")} />
      <MenuList caption={t("rd.more.settings")} rows={settingsRows(user?.role, t)} />
      <MeSection caption={t("rd.more.me")} />
    </Box>
  );
}
