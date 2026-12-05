import { z } from "zod";

export const LOCALES = ["en", "ar", "fr"] as const;

export const emailSchema = z.string().trim().toLowerCase().max(254).email();
export const passwordSchema = z
  .string()
  .min(10, "PASSWORD_TOO_SHORT")
  .max(128, "PASSWORD_TOO_LONG")
  .refine((p) => /[A-Za-z]/.test(p) && /\d/.test(p), "PASSWORD_TOO_WEAK");

export const registerSchema = z.object({
  fullName: z.string().trim().min(2).max(80),
  email: emailSchema,
  password: passwordSchema,
  country: z.string().trim().max(60).optional().default(""),
  locale: z.enum(LOCALES).default("en"),
  acceptTerms: z.literal(true),
});

export const loginSchema = z.object({ email: emailSchema, password: z.string().min(1).max(128) });
export const totpCodeSchema = z.string().trim().regex(/^(\d{6}|[A-Za-z0-9]{4}-?[A-Za-z0-9]{4})$/);

export const profileSchema = z.object({
  fullName: z.string().trim().min(2).max(80),
  country: z.string().trim().max(60).optional().default(""),
  phone: z.string().trim().max(30).regex(/^[+\d\s()-]*$/).optional().default(""),
  locale: z.enum(LOCALES),
});

export const contactSchema = z.object({
  name: z.string().trim().min(2).max(80),
  email: emailSchema,
  subject: z.string().trim().min(3).max(120),
  message: z.string().trim().min(10).max(4000),
});

export const ticketSchema = z.object({
  subject: z.string().trim().min(3).max(120),
  message: z.string().trim().min(5).max(4000),
});

export const replySchema = z.object({ message: z.string().trim().min(1).max(4000) });
