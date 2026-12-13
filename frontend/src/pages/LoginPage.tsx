import { Alert, Box, Button, Paper, TextField, Typography } from "@mui/material";
import axios from "axios";
import { useEffect, useState, type FormEvent } from "react";
import { api } from "../api/client";
import { useTranslation } from "react-i18next";
import { useLocation, useNavigate } from "react-router-dom";
import { SlowServerAlert } from "../components/SlowServerNotice";
import { useAuth } from "../context/AuthContext";

const LOCKOUT_MINUTES = 15;
// Pages where a teacher marks attendance or hifz: a mark sent with an ended session may be lost.
const JOURNAL_PATHS = ["/my-class", "/hifz-journal"];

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
  const { t } = useTranslation();
  const { login, sessionEnded, clearSessionEnded } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const returnPath = safeReturnPath((location.state as { from?: unknown } | null)?.from ?? sessionEnded?.from);
  const markMaybeLost = Boolean(sessionEnded && JOURNAL_PATHS.some((path) => isUnder(sessionEnded.from, path)));
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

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
      navigate((sameUser ? returnPath : null) ?? (me.role === "TEACHER" ? "/schedule" : "/dashboard"), {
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
      }}
    >
      <Paper elevation={3} sx={{ p: { xs: 3, sm: 4 }, width: "100%", maxWidth: 360 }}>
        <Box component="img" src="/pwa-icon-192.png" alt="" sx={{ width: 56, height: 56, borderRadius: 2, mb: 2, display: "block" }} />
        <Typography variant="h5" sx={{ mb: 3 }}>
          {t("app_title")}
        </Typography>
        <Typography variant="subtitle1" sx={{ mb: 2 }}>
          {t("login.title")}
        </Typography>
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
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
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
          {error && <Alert severity="error">{error}</Alert>}
          <SlowServerAlert active={submitting} />
          <Button type="submit" variant="contained" size="large" disabled={submitting}>
            {t("login.submit")}
          </Button>
        </Box>
      </Paper>
    </Box>
  );
}
