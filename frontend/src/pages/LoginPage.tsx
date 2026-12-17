import VisibilityOffOutlinedIcon from "@mui/icons-material/VisibilityOffOutlined";
import VisibilityOutlinedIcon from "@mui/icons-material/VisibilityOutlined";
import { Alert, Box, Button, IconButton, InputAdornment, Paper, TextField, ToggleButton, ToggleButtonGroup, Typography } from "@mui/material";
import axios from "axios";
import { useEffect, useState, type FormEvent } from "react";
import { api } from "../api/client";
import { useTranslation } from "react-i18next";
import { useLocation, useNavigate } from "react-router-dom";
import { SlowServerAlert } from "../components/SlowServerNotice";
import { useAuth } from "../context/AuthContext";

const LOCKOUT_MINUTES = 15;
// Pages where a teacher marks attendance or hifz: a mark sent with an ended session may be lost.
const JOURNAL_PATHS = ["/my-class", "/hifz-journal", "/lesson", "/hifz-lesson"];

// Only a path inside this app: "//evil.example" or "/\evil.example" would leave the site.
function safeReturnPath(from: unknown): string | null {
  if (typeof from !== "string" || !from.startsWith("/")) return null;
  if (from.startsWith("//") || from.startsWith("/\\") || from.startsWith("/login")) return null;
  return from;
}

function isUnder(location: string, path: string): boolean {
  return location === path || location.startsWith(`${path}?`) || location.startsWith(`${path}/`);
}

function lockoutMinutes(retryAfter: unknown): number {
  const seconds = Number(retryAfter);
  if (!Number.isFinite(seconds) || seconds <= 0) return LOCKOUT_MINUTES;
  return Math.min(LOCKOUT_MINUTES, Math.max(1, Math.ceil(seconds / 60)));
}

export default function LoginPage() {
  const { t, i18n } = useTranslation();
  const { login, sessionEnded, clearSessionEnded } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const returnPath = safeReturnPath((location.state as { from?: unknown } | null)?.from ?? sessionEnded?.from);
  const markMaybeLost = Boolean(sessionEnded && JOURNAL_PATHS.some((path) => isUnder(sessionEnded.from, path)));
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  // The free backend sleeps when idle and needs ~25 s to start. Poke it as soon as the login form
  // opens, so it is usually awake by the time the password is typed. Fire-and-forget.
  useEffect(() => {
    try {
      fetch(new URL("/health", api.defaults.baseURL), { mode: "no-cors" }).catch(() => {});
    } catch {
      /* bad base URL — nothing to warm up */
    }
  }, []);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const me = await login(username, password);
      // After "session ended" someone else may sign in on this device (a rector on a teacher's phone):
      // the previous user's page means nothing to them, so they start from their own home page.
      const sameUser = !sessionEnded || sessionEnded.userId === me.id;
      clearSessionEnded();
      navigate((sameUser ? returnPath : null) ?? "/today", {
        replace: true,
      });
    } catch (err) {
      if (axios.isAxiosError(err) && err.response?.status === 429) {
        setError(t("login.too_many_attempts", { minutes: lockoutMinutes(err.response.headers["retry-after"]) }));
      } else {
        setError(t("login.error"));
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Box
      sx={{
        display: "flex",
        minHeight: "100svh",
        alignItems: "center",
        justifyContent: "center",
        bgcolor: "background.default",
        px: 2,
        position: "relative",
      }}
    >
      <Box sx={{ position: "absolute", top: "calc(12px + env(safe-area-inset-top))", right: 12 }}>
        <ToggleButtonGroup exclusive size="small" value={i18n.language?.slice(0, 2)} onChange={(_e, v) => v && i18n.changeLanguage(v)}>
          <ToggleButton value="ky" lang="ky">Кыргызча</ToggleButton>
          <ToggleButton value="ru" lang="ru">Русский</ToggleButton>
          <ToggleButton value="en" lang="en">EN</ToggleButton>
        </ToggleButtonGroup>
      </Box>
      <Box sx={{ width: "100%", maxWidth: 380, pt: 8, pb: 4 }}>
        <Box sx={{ textAlign: "center", mb: 3 }}>
          <Box
            aria-hidden
            sx={{ width: 64, height: 64, borderRadius: "18px", bgcolor: "primary.main", color: "primary.contrastText", display: "grid", placeItems: "center", fontSize: 28, fontWeight: 700, mx: "auto", mb: 2 }}
          >
            К
          </Box>
          <Typography variant="h5" component="h1">
            {t("rd.login.org1")}
            <br />
            {t("rd.login.org2")}
          </Typography>
        </Box>
        <Paper variant="outlined" sx={{ p: { xs: 2.5, sm: 3 } }}>
          <Box component="form" onSubmit={handleSubmit} sx={{ display: "flex", flexDirection: "column", gap: 2 }}>
            <TextField
              label={t("login.username")}
              autoComplete="username"
              autoCapitalize="none"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              required
              autoFocus
            />
            <TextField
              label={t("login.password")}
              type={showPassword ? "text" : "password"}
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              error={Boolean(error)}
              helperText={error ?? undefined}
              slotProps={{
                // Read out at once by screen readers, like the alert it replaced (security AC-13).
                formHelperText: { role: "alert" },
                input: {
                  endAdornment: (
                    <InputAdornment position="end">
                      <IconButton
                        onClick={() => setShowPassword((v) => !v)}
                        aria-label={showPassword ? t("rd.login.hide_password") : t("rd.login.show_password")}
                        edge="end"
                      >
                        {showPassword ? <VisibilityOffOutlinedIcon /> : <VisibilityOutlinedIcon />}
                      </IconButton>
                    </InputAdornment>
                  ),
                },
              }}
            />
            {sessionEnded && !error && (
              <Alert severity="warning" data-testid="session-ended">
                {t("login.session_ended")}
                {markMaybeLost && (
                  <>
                    <br />
                    {t("login.last_mark_maybe_lost")}
                  </>
                )}
              </Alert>
            )}
            <SlowServerAlert active={submitting} />
            <Button type="submit" variant="contained" size="large" disabled={submitting || !username.trim() || !password}>
              {t("login.submit")}
            </Button>
          </Box>
        </Paper>
        <Typography variant="body2" color="text.secondary" sx={{ textAlign: "center", mt: 2, px: 2 }}>
          {t("rd.login.forgot")}
        </Typography>
      </Box>
    </Box>
  );
}
