import ArrowBackIosNewIcon from "@mui/icons-material/ArrowBackIosNew";
import {
  Alert,
  BottomNavigation,
  BottomNavigationAction,
  Box,
  Button,
  LinearProgress,
  List,
  ListItemButton,
  ListItemIcon,
  ListItemText,
  Paper,
  Snackbar,
  Typography,
  useMediaQuery,
  useTheme,
} from "@mui/material";
import { useQuery } from "@tanstack/react-query";
import { Suspense, useState } from "react";
import { useTranslation } from "react-i18next";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { hifzApi } from "./api/entities";
import ChangePasswordDialog from "./components/ChangePasswordDialog";
import { useAuth } from "./context/AuthContext";
import { ChangePasswordContext } from "./context/changePasswordContext";
import { isTopLevel, navTabs, parentOf, sectionOf } from "./lib/nav";
import { SHORT_SCREEN } from "./lib/media";

const SIDEBAR_WIDTH = 248;
/** Height of the phone tab bar without the home-indicator inset; pages keep this much free below. */
const TAB_BAR_HEIGHT = 64;

export default function Layout() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const theme = useTheme();
  const phone = useMediaQuery(theme.breakpoints.down("md"));
  const [changePasswordOpen, setChangePasswordOpen] = useState(false);
  const [dismissedNow, setDismissedNow] = useState(false);
  const [passwordChanged, setPasswordChanged] = useState(false);

  const role = user?.role;
  const isTeacher = role === "TEACHER";
  // «Хифз» is a tab only for a teacher who has hafiz groups; others never see it.
  const { data: myHifzGroups } = useQuery({ queryKey: ["hifz-groups"], queryFn: () => hifzApi.groups(), enabled: isTeacher });
  const teachesHifz = (myHifzGroups ?? []).length > 0;

  const tabs = navTabs(role, phone, teachesHifz);
  const current = sectionOf(location.pathname, role, phone);
  const topLevel = isTopLevel(location.pathname);

  const bannerKey = user?.id != null ? `pwd_prompt_dismissed_${user.id}` : null;
  const bannerDismissed = dismissedNow || (bannerKey !== null && readSession(bannerKey) === "1");
  function dismissBanner() {
    if (bannerKey) writeSession(bannerKey, "1");
    setDismissedNow(true);
  }
  const showRecommendBanner = Boolean(user?.must_change_password) && !bannerDismissed;

  const roleLabel = user ? t(`users.role_${user.role.toLowerCase()}`) : "";
  const displayName = user?.full_name || user?.username || "";

  function goBack() {
    // Opened by a link (no history inside the app): go to the page's own section instead of leaving.
    const state = window.history.state as { idx?: number } | null;
    if (state?.idx && state.idx > 0) navigate(-1);
    else navigate(parentOf(location.pathname, role, phone));
  }

  const sidebar = (
    <Box
      component="nav"
      aria-label={t("rd.nav.main_menu")}
      sx={{
        width: SIDEBAR_WIDTH,
        flexShrink: 0,
        position: "sticky",
        top: 0,
        height: "100svh",
        borderRight: 1,
        borderColor: "divider",
        bgcolor: "background.paper",
        display: "flex",
        flexDirection: "column",
        p: 2,
        gap: 2,
        boxSizing: "border-box",
      }}
    >
      <Box sx={{ display: "flex", alignItems: "center", gap: 1.25, px: 1, pt: 0.5 }}>
        <Box
          aria-hidden
          sx={{
            width: 36,
            height: 36,
            borderRadius: "10px",
            bgcolor: "primary.main",
            color: "primary.contrastText",
            display: "grid",
            placeItems: "center",
            fontWeight: 700,
          }}
        >
          К
        </Box>
        <Typography sx={{ fontWeight: 700, fontSize: 17 }}>{t("rd.nav.app_name")}</Typography>
      </Box>
      <List sx={{ display: "flex", flexDirection: "column", gap: 0.5, p: 0 }}>
        {tabs.map((tab) => {
          const active = current === tab.section;
          return (
            <ListItemButton
              key={tab.section}
              component={NavLink}
              to={tab.to}
              aria-current={active ? "page" : undefined}
              sx={{
                borderRadius: "12px",
                minHeight: 48,
                color: active ? "primary.main" : "text.primary",
                bgcolor: active ? "action.selected" : undefined,
                "& .MuiListItemIcon-root": { color: active ? "primary.main" : "text.secondary", minWidth: 40 },
                "& .MuiListItemText-primary": { fontWeight: active ? 700 : 600 },
              }}
            >
              <ListItemIcon>{tab.icon}</ListItemIcon>
              <ListItemText primary={t(tab.labelKey)} />
            </ListItemButton>
          );
        })}
      </List>
      <Box sx={{ mt: "auto", px: 1, minWidth: 0 }}>
        <Typography variant="body2" sx={{ fontWeight: 600 }} noWrap title={displayName}>
          {displayName}
        </Typography>
        <Typography variant="caption" color="text.secondary" noWrap component="div">
          {roleLabel}
          {role === "RECTOR" ? ` · ${t("rd.nav.scope_all")}` : ""}
        </Typography>
      </Box>
    </Box>
  );

  const tabBar = (
    <Paper
      component="nav"
      aria-label={t("rd.nav.main_menu")}
      square
      elevation={0}
      sx={{
        position: "fixed",
        left: 0,
        right: 0,
        bottom: 0,
        zIndex: (th) => th.zIndex.appBar,
        borderTop: 1,
        borderColor: "divider",
        pb: "env(safe-area-inset-bottom)",
        borderRadius: 0,
      }}
    >
      <BottomNavigation showLabels value={current ?? false} sx={{ height: TAB_BAR_HEIGHT, bgcolor: "background.paper", [SHORT_SCREEN]: { height: 48, "& .MuiSvgIcon-root": { fontSize: 20 } } }}>
        {tabs.map((tab) => (
          <BottomNavigationAction
            key={tab.section}
            value={tab.section}
            label={t(tab.labelKey)}
            icon={tab.icon}
            component={NavLink}
            to={tab.to}
            sx={{
              minWidth: 0,
              color: "text.secondary",
              "&.Mui-selected": { color: "primary.main" },
              "& .MuiBottomNavigationAction-label": { fontSize: 12, fontWeight: 600, mt: 0.25 },
              "& .MuiBottomNavigationAction-label.Mui-selected": { fontSize: 12, fontWeight: 700 },
            }}
          />
        ))}
      </BottomNavigation>
    </Paper>
  );

  return (
    <ChangePasswordContext.Provider value={() => setChangePasswordOpen(true)}>
      <Box sx={{ display: "flex", minHeight: "100svh", bgcolor: "background.default" }}>
        {!phone && sidebar}
        <Box
          component="main"
          sx={{
            flexGrow: 1,
            minWidth: 0,
            px: { xs: 2, sm: 3, md: 4 },
            pt: { xs: "calc(12px + env(safe-area-inset-top))", md: 3 },
            pb: { xs: `calc(${TAB_BAR_HEIGHT + 24}px + env(safe-area-inset-bottom))`, md: 4 },
            // Upright tablets use the phone layout: keep its column centred instead of stretched edge to edge.
            maxWidth: { xs: 800, md: 1280 },
            mx: { xs: "auto", md: 0 },
            width: "100%",
            overflowX: "clip",
          }}
        >
          {!topLevel && (
            <Box sx={{ mb: 1, ml: -1 }}>
              <Button
                onClick={goBack}
                startIcon={<ArrowBackIosNewIcon sx={{ fontSize: "16px !important" }} />}
                sx={{ color: "text.secondary", minHeight: 44, px: 1 }}
              >
                {t("rd.nav.back")}
              </Button>
            </Box>
          )}
          {showRecommendBanner && (
            <Alert
              severity="info"
              sx={{ mb: 2 }}
              action={
                <Button color="inherit" size="small" onClick={dismissBanner}>
                  {t("password.recommend_dismiss")}
                </Button>
              }
            >
              {t("password.recommend_banner")}{" "}
              <Button size="small" onClick={() => setChangePasswordOpen(true)}>
                {t("password.recommend_action")}
              </Button>
            </Alert>
          )}
          <Suspense fallback={<LinearProgress sx={{ mt: 1 }} />}>
            <Outlet />
          </Suspense>
        </Box>
        {phone && tabBar}
        <ChangePasswordDialog
          open={changePasswordOpen}
          onClose={() => setChangePasswordOpen(false)}
          onChanged={() => {
            dismissBanner();
            setPasswordChanged(true);
          }}
        />
        {/* Shown here, not in the dialog: the dialog closes on success and would take the message with it. */}
        <Snackbar
          open={passwordChanged}
          autoHideDuration={4000}
          onClose={() => setPasswordChanged(false)}
          message={t("password.changed")}
        />
      </Box>
    </ChangePasswordContext.Provider>
  );
}

// sessionStorage can throw (private mode, blocked storage) — the banner then simply shows again.
function readSession(key: string): string | null {
  try {
    return sessionStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeSession(key: string, value: string) {
  try {
    sessionStorage.setItem(key, value);
  } catch {
    /* ignore */
  }
}
