import axios from "axios";

export const api = axios.create({
  baseURL: import.meta.env.VITE_API_BASE_URL ?? "http://localhost:8000/api/v1",
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem("access_token");
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

/** Called with the Authorization header of the request that got a 401. */
type UnauthorizedHandler = (sentAuthorization: string | undefined) => void;
let unauthorizedHandler: UnauthorizedHandler | null = null;

export function setUnauthorizedHandler(handler: UnauthorizedHandler | null) {
  unauthorizedHandler = handler;
}

// A 401 anywhere but the login form means the token is no longer accepted (password changed,
// account removed, expired): AuthContext ends the session instead of every page showing load errors.
// A wrong password on /auth/login is also a 401, but that is the form's own error.
api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (axios.isAxiosError(error) && error.response?.status === 401) {
      const url = error.config?.url ?? "";
      if (!url.endsWith("/auth/login")) {
        const sent = error.config?.headers?.Authorization;
        unauthorizedHandler?.(typeof sent === "string" ? sent : undefined);
      }
    }
    return Promise.reject(error);
  },
);

export * from "./types";
