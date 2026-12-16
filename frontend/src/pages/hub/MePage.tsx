import MenuBookOutlinedIcon from "@mui/icons-material/MenuBookOutlined";
import { Avatar, Box, Paper, Typography } from "@mui/material";
import { useTranslation } from "react-i18next";
import MenuList from "../../components/ui/MenuList";
import PageHeader from "../../components/ui/PageHeader";
import { useAuth } from "../../context/AuthContext";
import MeSection from "./MeSection";

/** Teacher «Мен»: who I am, the full journal (all lessons, progress) and the personal settings. */
export default function MePage() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const name = user?.full_name || user?.username || "";
  return (
    <Box sx={{ maxWidth: 720, mx: { xs: "auto", md: 0 } }}>
      <PageHeader title={t("rd.me.title")} />
      <Paper variant="outlined" sx={{ p: 2, mb: 2.5, display: "flex", alignItems: "center", gap: 2 }}>
        <Avatar sx={{ width: 52, height: 52, bgcolor: "primary.main", color: "primary.contrastText", fontWeight: 700 }}>
          {name.charAt(0)}
        </Avatar>
        <Box sx={{ minWidth: 0 }}>
          <Typography sx={{ fontWeight: 700, fontSize: 17 }} noWrap>
            {name}
          </Typography>
          <Typography variant="body2" color="text.secondary">
            {user ? t(`users.role_${user.role.toLowerCase()}`) : ""} · {user?.username}
          </Typography>
        </Box>
      </Paper>
      {user?.role === "TEACHER" && (
        <MenuList rows={[{ label: t("rd.me.full_journal"), to: "/my-class", icon: <MenuBookOutlinedIcon /> }]} />
      )}
      <MeSection />
    </Box>
  );
}
