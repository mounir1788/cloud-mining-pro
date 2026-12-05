export type RoleName = "USER" | "SUPPORT" | "ADMIN";

export type Permission =
  | "dashboard:access"
  | "admin:access"
  | "admin:users"
  | "admin:finance"
  | "admin:plans"
  | "admin:simulation"
  | "admin:cms"
  | "admin:logs"
  | "admin:settings"
  | "support:manage";

const MATRIX: Record<RoleName, readonly Permission[]> = {
  USER: ["dashboard:access"],
  SUPPORT: ["dashboard:access", "admin:access", "support:manage"],
  ADMIN: [
    "dashboard:access", "admin:access", "admin:users", "admin:finance", "admin:plans",
    "admin:simulation", "admin:cms", "admin:logs", "admin:settings", "support:manage",
  ],
};

export function can(role: string | null | undefined, permission: Permission): boolean {
  if (!role || !(role in MATRIX)) return false;
  return MATRIX[role as RoleName].includes(permission);
}

export function permissionsOf(role: string): readonly Permission[] {
  return MATRIX[role as RoleName] ?? [];
}
