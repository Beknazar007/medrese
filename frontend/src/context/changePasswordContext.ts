import { createContext, useContext } from "react";

/** Opens the change-password dialog owned by Layout (from «Мен» or a notice anywhere). */
export const ChangePasswordContext = createContext<() => void>(() => {});

export function useOpenChangePassword() {
  return useContext(ChangePasswordContext);
}
