import DarkModeOutlinedIcon from "@mui/icons-material/DarkModeOutlined";
import KeyOutlinedIcon from "@mui/icons-material/KeyOutlined";
import LogoutIcon from "@mui/icons-material/Logout";
import TranslateIcon from "@mui/icons-material/Translate";
import { Box, Paper, Switch, ToggleButton, ToggleButtonGroup, Typography } from "@mui/material";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import MenuList from "../../components/ui/MenuList";
import { useAuth } from "../../context/AuthContext";
import { useOpenChangePassword } from "../../context/changePasswordContext";
import { useConfirm } from "../../context/ConfirmContext";
import { useColorMode } from "../../hooks/useColorMode";

const LANGS = [
  { code: "ky", label: "Кыргызча" },
  { code: "ru", label: "Русский" },
  { code: "en", label: "English" },
];

/** Language, night mode, password and logout: the same block in «Мен», «Дагы» and «Жөндөөлөр». */
export default function MeSection({ caption }: { caption?: string }) {
  const { t, i18n } = useTranslation();
  const colorMode = useColorMode();
  const { logout } = useAuth();
  const navigate = useNavigate();
  const confirm = useConfirm();
  const openChangePassword = useOpenChangePassword();
  const lang = i18n.language?.slice(0, 2) ?? "ky";

  async function handleLogout() {
    const ok = await confirm({ message: t("nav.logout_confirm"), confirmLabel: t("nav.logout") });
    if (!ok) return;
    logout();
    navigate("/login");
  }

  return (
    <Box>
      {caption && (
        <Typography variant="overline" component="h2" color="text.secondary" sx={{ display: "block", px: 0.5, mb: 0.75 }}>
          {caption}
        </Typography>
      )}
      <Paper variant="outlined" sx={{ p: 2, mb: 1.5, display: "flex", flexDirection: "column", gap: 2 }}>
        <Box>
          <Box sx={{ display: "flex", alignItems: "center", gap: 1.5, mb: 1 }}>
            <TranslateIcon sx={{ color: "text.secondary" }} />
            <Typography sx={{ fontWeight: 600 }} id="lang-label">
              {t("rd.me.language")}
            </Typography>
          </Box>
          <ToggleButtonGroup
            exclusive
            fullWidth
            value={lang}
            aria-labelledby="lang-label"
            onChange={(_e, v) => v && i18n.changeLanguage(v)}
          >
            {LANGS.map((l) => (
              <ToggleButton key={l.code} value={l.code} lang={l.code}>
                {l.label}
              </ToggleButton>
            ))}
          </ToggleButtonGroup>
        </Box>
        <Box
          component="label"
          sx={{ display: "flex", alignItems: "center", gap: 1.5, minHeight: 48, cursor: "pointer" }}
        >
          <DarkModeOutlinedIcon sx={{ color: "text.secondary" }} />
          <Typography sx={{ fontWeight: 600, flex: 1 }}>{t("rd.me.night")}</Typography>
          <Switch checked={colorMode.mode === "dark"} onChange={colorMode.toggle} />
        </Box>
      </Paper>
      <MenuList
        rows={[
          { label: t("rd.me.password"), icon: <KeyOutlinedIcon />, onClick: openChangePassword },
          { label: t("rd.me.logout"), icon: <LogoutIcon />, onClick: handleLogout, danger: true },
        ]}
      />
    </Box>
  );
}
