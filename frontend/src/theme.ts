import { createTheme, type PaletteMode } from "@mui/material/styles";

/** Color of the browser chrome per mode (<meta name="theme-color">): the page ground, since the
 *  redesigned app has a light top bar instead of a blue one. */
export const BAR_COLOR: Record<PaletteMode, string> = { light: "#F5F7FB", dark: "#121417" };

/** Design tokens of the redesign (canvas «Основа» and «Түнкү режим»). Every pair was checked for
 *  contrast: ink on ground ≥ 14:1, muted ≥ 7:1, primary button text ≥ 7:1. */
export const TOKENS = {
  light: {
    ground: "#F5F7FB",
    card: "#FFFFFF",
    line: "#E3E8F0",
    control: "#CBD3E1",
    ink: "#1B2433",
    muted: "#4B5565",
    faint: "#8A94A6",
    primary: "#2f5fb3",
    primaryDark: "#234a8c",
    onPrimary: "#FFFFFF",
    primarySoft: "#E6ECF7",
    danger: "#B3410E",
    dangerDark: "#8A2F08",
    success: "#2E7D4F",
    segment: "#E9EDF4",
    toast: "#1B2433",
    toastAction: "#9DB8EA",
  },
  dark: {
    ground: "#121417",
    card: "#1A1D22",
    line: "#2E3238",
    control: "#3A3F47",
    ink: "#ECEEF2",
    muted: "#A9B1BE",
    faint: "#7D8594",
    primary: "#7EA6EE",
    primaryDark: "#9DBBF2",
    onPrimary: "#0B1730",
    primarySoft: "#1B2A45",
    danger: "#E0703F",
    dangerDark: "#F59C7C",
    success: "#5FB57E",
    segment: "#22262C",
    toast: "#2E3440",
    toastAction: "#A9C4F5",
  },
} as const;

export const makeTheme = (mode: PaletteMode) => {
  const k = TOKENS[mode];
  return createTheme({
    palette: {
      mode,
      primary: { main: k.primary, dark: k.primaryDark, contrastText: k.onPrimary },
      error: { main: k.danger, dark: k.dangerDark, contrastText: mode === "light" ? "#fff" : "#1A0A04" },
      success: { main: k.success },
      warning: { main: "#F2B54B", contrastText: "#3A2A06" },
      background: { default: k.ground, paper: k.card },
      text: { primary: k.ink, secondary: k.muted, disabled: k.faint },
      divider: k.line,
    },
    shape: { borderRadius: 12 },
    typography: {
      fontFamily: '"Inter Variable", Inter, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
      // h5 = page titles, h6 = section titles: one responsive size here instead of per page.
      h4: { fontWeight: 700, fontSize: "1.5rem", lineHeight: 1.25 },
      h5: { fontWeight: 700, fontSize: "1.375rem", lineHeight: 1.25, "@media (min-width:600px)": { fontSize: "1.5rem" } },
      h6: { fontWeight: 700, fontSize: "1.0625rem", lineHeight: 1.3, "@media (min-width:600px)": { fontSize: "1.15rem" } },
      body1: { fontSize: "0.9375rem" },
      // ALL-CAPS Cyrillic ("ӨЗГӨРТҮҮ") is hard to read; sentence case everywhere.
      button: { textTransform: "none", fontWeight: 600, fontSize: "0.9375rem" },
      overline: { textTransform: "none", fontWeight: 700, letterSpacing: "0.02em", fontSize: "0.75rem" },
    },
    components: {
      MuiCssBaseline: { styleOverrides: { body: { WebkitTapHighlightColor: "transparent" } } },
      // Kit: main 52 px (one per screen), secondary 48, text/small 44. Nothing a finger presses is
      // smaller than 44 px.
      MuiButton: {
        defaultProps: { disableElevation: true },
        styleOverrides: {
          root: { borderRadius: 12, minHeight: 48, paddingInline: 18 },
          sizeLarge: { minHeight: 52, fontSize: "0.9375rem" },
          sizeSmall: { minHeight: 44, paddingInline: 14, fontSize: "0.875rem" },
          outlined: {
            borderWidth: 1.5,
            borderColor: k.control,
            color: k.ink,
            "&:hover": { borderWidth: 1.5, borderColor: k.muted, backgroundColor: k.segment },
          },
          text: { minHeight: 44 },
        },
      },
      MuiIconButton: {
        styleOverrides: { root: { minWidth: 44, minHeight: 44 } },
      },
      MuiFab: {
        styleOverrides: {
          root: { textTransform: "none", fontWeight: 600, boxShadow: "0 6px 16px rgba(47,95,179,.3)" },
          extended: { height: 56, borderRadius: 28, paddingInline: "16px 20px", gap: 8 },
        },
      },
      MuiPaper: {
        styleOverrides: {
          root: { backgroundImage: "none" },
          outlined: { borderColor: k.line },
          rounded: { borderRadius: 16 },
        },
      },
      MuiCard: { defaultProps: { variant: "outlined" } },
      MuiOutlinedInput: {
        styleOverrides: {
          root: {
            borderRadius: 12,
            backgroundColor: k.card,
            "& .MuiOutlinedInput-notchedOutline": { borderWidth: 1.5, borderColor: k.control },
            "&.Mui-focused .MuiOutlinedInput-notchedOutline": { borderWidth: 2 },
          },
        },
      },
      MuiInputLabel: { styleOverrides: { root: { fontWeight: 500 } } },
      MuiChip: {
        styleOverrides: {
          root: { borderRadius: 14, fontWeight: 700, fontSize: "0.75rem" },
          clickable: { minHeight: 44, borderRadius: 22, fontSize: "0.8125rem", fontWeight: 600 },
        },
      },
      MuiTab: { styleOverrides: { root: { textTransform: "none", fontWeight: 600, fontSize: "0.9375rem", minHeight: 48 } } },
      MuiToggleButtonGroup: {
        styleOverrides: {
          root: { backgroundColor: k.segment, borderRadius: 12, padding: 4, gap: 4 },
          grouped: { border: "none !important", borderRadius: "9px !important" },
        },
      },
      MuiToggleButton: {
        styleOverrides: {
          root: {
            textTransform: "none",
            fontWeight: 600,
            minHeight: 44,
            color: k.muted,
            "&.Mui-selected": {
              backgroundColor: k.card,
              color: k.ink,
              fontWeight: 700,
              boxShadow: "0 1px 2px rgba(16,24,40,.1)",
              "&:hover": { backgroundColor: k.card },
            },
          },
        },
      },
      MuiAppBar: {
        defaultProps: { elevation: 0, color: "inherit" },
        styleOverrides: { root: { backgroundColor: k.ground, color: k.ink } },
      },
      MuiTableCell: {
        styleOverrides: {
          root: { borderColor: k.line },
          head: { fontWeight: 600, color: k.muted, fontSize: "0.8125rem" },
        },
      },
      MuiDialog: {
        styleOverrides: {
          paper: { borderRadius: 18 },
          // Full-screen dialogs (phones) cover the whole viewport, and with viewport-fit=cover
          // that includes the notch/status bar and the home indicator — keep content clear of both.
          paperFullScreen: {
            borderRadius: 0,
            paddingTop: "env(safe-area-inset-top)",
            paddingBottom: "env(safe-area-inset-bottom)",
            paddingLeft: "env(safe-area-inset-left)",
            paddingRight: "env(safe-area-inset-right)",
          },
        },
      },
      MuiDialogTitle: { styleOverrides: { root: { fontWeight: 700, fontSize: "1.0625rem" } } },
      MuiDrawer: {
        styleOverrides: {
          paper: {},
          root: { "& .MuiDrawer-paperAnchorBottom": { borderRadius: "20px 20px 0 0", paddingBottom: "env(safe-area-inset-bottom)" } },
        },
      },
      MuiSnackbar: {
        // Toasts sit above the bottom tab bar on the phone (canvas: dark toast with «Кайтаруу»),
        // never over the main button of a full-screen form.
        defaultProps: { anchorOrigin: { vertical: "bottom", horizontal: "center" } },
        styleOverrides: {
          anchorOriginBottomCenter: ({ theme }) => ({
            bottom: "calc(84px + env(safe-area-inset-bottom))",
            [theme.breakpoints.up("md")]: { bottom: 24 },
          }),
        },
      },
      MuiSnackbarContent: {
        styleOverrides: {
          root: { backgroundColor: k.toast, color: "#fff", borderRadius: 12, fontSize: "0.875rem" },
          action: { "& .MuiButton-root": { color: k.toastAction, fontWeight: 700 } },
        },
      },
      MuiAlert: {
        styleOverrides: {
          root: { borderRadius: 12, fontSize: "0.875rem", alignItems: "center" },
        },
      },
      MuiDialogActions: {
        styleOverrides: {
          root: {
            padding: "12px 20px 20px",
            gap: 8,
            // On a full-screen dialog the actions become a bottom bar of equal, thumb-sized buttons.
            ".MuiDialog-paperFullScreen > &": {
              padding: "12px 16px",
              gap: 12,
              borderTop: `1px solid ${k.line}`,
              "& > .MuiButton-root": { flex: 1, minHeight: 48, marginLeft: 0 },
            },
          },
        },
      },
      MuiListItemButton: { styleOverrides: { root: { minHeight: 48 } } },
      MuiMenuItem: { styleOverrides: { root: { minHeight: 48 } } },
    },
  });
};
