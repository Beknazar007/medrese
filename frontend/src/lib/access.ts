import type { CurrentUser } from "../api/types";

/** A dean not assigned to any department: the server answers 403 on department-scoped reports. */
export function isDeanWithoutDepartment(user: CurrentUser | null | undefined): boolean {
  return user?.role === "DEAN" && user.headed_department_id == null;
}
