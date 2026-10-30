export const UserRole = {
  USER: 0,
  ADMIN: 1,
  MOD: 2
} as const;

export type UserRole = (typeof UserRole)[keyof typeof UserRole];

export const isDashboardRole = (role: UserRole): boolean =>
  role === UserRole.ADMIN || role === UserRole.MOD;
