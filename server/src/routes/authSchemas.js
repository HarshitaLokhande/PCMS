const { z } = require('zod');

const MAX_PASSWORD_BYTES = 72;

const emailField = z.string().trim().toLowerCase().max(254).pipe(z.email());

// Unknown keys are stripped (not rejected), so a client-sent role is ignored (D4, AUTH-4).
const registerSchema = z.object({
  name: z.string().trim().min(2).max(100),
  email: emailField,
  password: z
    .string()
    .min(8)
    .refine((value) => Buffer.byteLength(value, 'utf8') <= MAX_PASSWORD_BYTES, {
      error: `Password must be at most ${MAX_PASSWORD_BYTES} bytes`,
    }),
});

const loginSchema = z.object({
  email: emailField,
  password: z.string().min(1).max(128),
});

module.exports = { emailField, registerSchema, loginSchema };
