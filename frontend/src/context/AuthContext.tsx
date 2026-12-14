import { useQueryClient } from "@tanstack/react-query";
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { api, setUnauthorizedHandler, type CurrentUser } from "../api/client";

/** Set when the server stopped accepting the token mid-session; `from` is the page to return to,
 * `userId` whose page it was (null if the token could not be read). */
export interface SessionEnded {
  from: string;
  userId: number | null;
}

interface AuthContextValue {
  user: CurrentUser | null;
  isLoading: boolean;
  sessionEnded: SessionEnded | null;
  login: (username: string, password: string) => Promise<CurrentUser>;
  logout: () => void;
  refreshUser: () => Promise<void>;
  setToken: (token: string) => void;
  clearSessionEnded: () => void;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

const TOKEN_KEY = "access_token";

// The token's own `sub` says whose session ended, even when /auth/me never answered (page reloaded
// after the password was changed elsewhere). Only read, never trusted: the server checks the signature.
function tokenUserId(token: string): number | null {
  try {
    const payload = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    const id = Number(JSON.parse(atob(payload)).sub);
    return Number.isInteger(id) ? id : null;
  } catch {
    return null;
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [user, setUser] = useState<CurrentUser | null>(null);
  const [sessionEnded, setSessionEnded] = useState<SessionEnded | null>(null);
  // Only a stored token needs checking with the server; without one we know right away.
  const [isLoading, setIsLoading] = useState(() => Boolean(localStorage.getItem(TOKEN_KEY)));

  const endSession = useCallback(
    (sentAuthorization: string | undefined) => {
      const stored = localStorage.getItem(TOKEN_KEY);
      // Only the token in use right now can end the session: parallel requests all failing at once,
      // or a late 401 for a token already replaced (after a password change or a new login), are ignored.
      if (!stored || sentAuthorization !== `Bearer ${stored}`) return;
      localStorage.removeItem(TOKEN_KEY);
      setSessionEnded({ from: window.location.pathname + window.location.search, userId: tokenUserId(stored) });
      setUser(null);
      // Whoever signs in next on this device must not see the previous user's cached data.
      queryClient.clear();
    },
    [queryClient],
  );

  useEffect(() => {
    setUnauthorizedHandler(endSession);
    return () => setUnauthorizedHandler(null);
  }, [endSession]);

  useEffect(() => {
    if (!localStorage.getItem(TOKEN_KEY)) return;
    // A 401 here (password changed on another device) goes through endSession, so a reloaded page
    // shows "session ended" on the login screen too.
    api
      .get<CurrentUser>("/auth/me")
      .then((res) => setUser(res.data))
      .catch(() => localStorage.removeItem(TOKEN_KEY))
      .finally(() => setIsLoading(false));
  }, []);

  async function login(username: string, password: string) {
    const form = new URLSearchParams();
    form.set("username", username);
    form.set("password", password);
    const { data } = await api.post("/auth/login", form, {
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
    });
    localStorage.setItem(TOKEN_KEY, data.access_token);
    const me = await api.get<CurrentUser>("/auth/me");
    setUser(me.data);
    return me.data;
  }

  function logout() {
    localStorage.removeItem(TOKEN_KEY);
    setUser(null);
    // Same as endSession: the next person on this phone must not find the previous user's cached
    // lists — documents included — in memory.
    queryClient.clear();
  }

  async function refreshUser() {
    const me = await api.get<CurrentUser>("/auth/me");
    setUser(me.data);
  }

  function setToken(token: string) {
    localStorage.setItem(TOKEN_KEY, token);
  }

  const clearSessionEnded = useCallback(() => setSessionEnded(null), []);

  return (
    <AuthContext.Provider
      value={{ user, isLoading, sessionEnded, login, logout, refreshUser, setToken, clearSessionEnded }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}
