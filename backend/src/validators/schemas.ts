import { z } from "zod";
import { companySegmentSchema } from "../domain/models.js";

const loginSchema = z.string().trim().min(3).max(80);
const emailSchema = z.string().trim().email().max(254).transform((value) => value.toLowerCase());
const companyLogoSchema = z
  .string()
  .max(1_400_000)
  .regex(/^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/)
  .nullable()
  .optional()
  .default(null);
export const passwordSchema = z
  .string()
  .min(8)
  .max(72)
  .refine((value) => Buffer.byteLength(value, "utf8") <= 72, {
    message: "A senha não pode exceder 72 bytes.",
  });

export const credentialsSchema = z.object({
  login: z.string().trim().min(1).max(254),
  password: z.string().min(1).max(72),
});

export const createCompanySchema = z.object({
  companyName: z.string().trim().min(2).max(120),
  email: emailSchema,
  login: loginSchema,
  temporaryPassword: passwordSchema,
  segment: companySegmentSchema.optional().default("climatization"),
  logoDataUrl: companyLogoSchema,
});

export const updateCompanySchema = z.object({
  companyName: z.string().trim().min(2).max(120),
  email: emailSchema,
  segment: companySegmentSchema,
  logoDataUrl: companyLogoSchema,
}).strict();

export const createCompanyUserSchema = z.object({
  email: emailSchema,
  login: loginSchema,
  temporaryPassword: passwordSchema,
});

export const accountStatusSchema = z.object({
  status: z.enum(["active", "blocked"]),
});

export const temporaryPasswordBodySchema = z.object({
  temporaryPassword: passwordSchema,
});

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1).max(72),
    newPassword: passwordSchema,
  })
  .refine((value) => value.currentPassword !== value.newPassword, {
    path: ["newPassword"],
    message: "A nova senha deve ser diferente da senha atual.",
  });

export const requestPasswordResetSchema = z.object({
  email: emailSchema,
}).strict();

export const resetPasswordSchema = z.object({
  token: z.string().min(32).max(128),
  newPassword: passwordSchema,
}).strict();

export const adminLoginSchema = credentialsSchema;
export const clientLoginSchema = credentialsSchema;
