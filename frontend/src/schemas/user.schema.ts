import { z } from "zod";

import { UserRole } from "@/constants/user-role.constants";

export const UserSchema = z.object({
  id: z.string().min(1),
  username: z.string().min(1).nullable().optional(),
  walletAddress: z.string().min(1),
  role: z.union([z.literal(UserRole.USER), z.literal(UserRole.ADMIN), z.literal(UserRole.MOD)]),
  bio: z.string().optional(),
  image: z.url().or(z.literal("")),
  posts: z.array(z.unknown()).optional(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime()
});

export type User = z.infer<typeof UserSchema>;
