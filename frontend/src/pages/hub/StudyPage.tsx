import { useTranslation } from "react-i18next";
import MenuList from "../../components/ui/MenuList";
import PageHeader from "../../components/ui/PageHeader";
import { useAuth } from "../../context/AuthContext";
import { studyRows } from "./hubRows";

export default function StudyPage() {
  const { t } = useTranslation();
  const { user } = useAuth();
  return (
    <>
      <PageHeader title={t("rd.nav.study")} />
      <MenuList rows={studyRows(user?.role, t)} />
    </>
  );
}
