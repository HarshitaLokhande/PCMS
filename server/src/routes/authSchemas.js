const { z } = require('zod');

const MAX_PASSWORD_BYTES = 72;

const emailField = z.string().trim().toLowerCase().max(254).pipe(z.email());

const passwordField = z
  .string()
  .min(8)
  .refine((value) => Buffer.byteLength(value, 'utf8') <= MAX_PASSWORD_BYTES, {
    error: `Password must be at most ${MAX_PASSWORD_BYTES} bytes`,
  });

// Unknown keys are stripped (not rejected), so a client-sent role is ignored (D4, AUTH-4).
const registerSchema = z.object({
  name: z.string().trim().min(2).max(100),
  email: emailField,
  password: passwordField,
});

const loginSchema = z.object({
  email: emailField,
  password: z.string().min(1).max(128),
});

const forgotPasswordSchema = z.object({
  email: emailField,
});

const resetPasswordSchema = z.object({
  token: z.string().regex(/^[0-9a-f]{64}$/, { error: 'Token must be 64 hex characters' }),
  password: passwordField,
});

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1).max(128),
  newPassword: passwordField,
});

module.exports = {
  emailField,
  registerSchema,
  loginSchema,
  forgotPasswordSchema,
  resetPasswordSchema,
  changePasswordSchema,
};
