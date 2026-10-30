import { z } from "zod";

import { UserSchema } from "@/schemas/user.schema";

const stellarAddressPattern = /^G[A-Z2-7]{55}$/;
const walletAddressSchema = z
  .string()
  .trim()
  .regex(stellarAddressPattern, "Enter a valid Stellar wallet address.");

export const CreateUserFormSchema = z.object({
  walletAddress: walletAddressSchema,
  username: z.string().trim(),
  bio: z.string().trim(),
  image: z.string().trim()
});

export const CreateUserRequestSchema = z.object({
  walletAddress: walletAddressSchema,
  username: z.string().trim().min(1, "Username is required when provided.").optional(),
  bio: z.string().trim().min(1, "Bio is required when provided.").optional(),
  image: z.string().trim().min(1, "Image is required when provided.").optional()
});

export const CreateUserResponseSchema = UserSchema;

export type CreateUserFormValues = z.infer<typeof CreateUserFormSchema>;
export type CreateUserPayload = z.output<typeof CreateUserRequestSchema>;
export type CreateUserResponse = z.infer<typeof CreateUserResponseSchema>;

export const normalizeCreateUserPayload = (values: CreateUserFormValues): CreateUserPayload =>
  CreateUserRequestSchema.parse({
    ...values,
    username: values.username || undefined,
    bio: values.bio || undefined,
    image: values.image || undefined
  });
