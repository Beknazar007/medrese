// Same rule as the server (backend/app/schemas/password.py), checked here so the form answers
// before a request is sent. Length is in characters, like Python's len(); the upper limit is
// bcrypt's 72 bytes, which in Cyrillic (2 bytes a letter) is 36 letters.
export const PASSWORD_MIN_CHARS = 8;
export const PASSWORD_MAX_BYTES = 72;

export function passwordProblem(password: string): "password.too_short" | "password.too_long" | null {
  if ([...password].length < PASSWORD_MIN_CHARS) return "password.too_short";
  if (new TextEncoder().encode(password).length > PASSWORD_MAX_BYTES) return "password.too_long";
  return null;
}
