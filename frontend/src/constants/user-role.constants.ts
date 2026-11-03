export const UserRole = {
  USER: 0,
  ADMIN: 1,
  MOD: 2
} as const;

export type UserRole = (typeof UserRole)[keyof typeof UserRole];
