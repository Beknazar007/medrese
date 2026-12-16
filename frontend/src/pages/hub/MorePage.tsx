import { useTranslation } from "react-i18next";
import MenuList from "../../components/ui/MenuList";
import PageHeader from "../../components/ui/PageHeader";
import { useAuth } from "../../context/AuthContext";
import MeSection from "./MeSection";
import { settingsRows, studyRows } from "./hubRows";

/** Phone «Дагы» of the rector and dean: the sections that have no tab of their own. */
export default function MorePage() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const scope = user?.role === "RECTOR" ? ` · ${t("rd.nav.scope_all")}` : "";
  return (
    <>
      <PageHeader
        title={t("rd.nav.more")}
        subtitle={`${user?.full_name || user?.username || ""} · ${user ? t(`users.role_${user.role.toLowerCase()}`) : ""}${scope}`}
      />
      <MenuList caption={t("rd.more.study")} rows={studyRows(user?.role, t)} />
      <MenuList caption={t("rd.more.settings")} rows={settingsRows(user?.role, t)} />
      <MeSection caption={t("rd.more.me")} />
    </>
  );
}
