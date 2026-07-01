import { z } from 'zod';

export const loginSchema = z.object({
  student_id: z.string().trim().min(1).max(64),
  password: z.string().min(1).max(128),
});

export const registerSchema = z.object({
  student_id: z.string().trim().min(1).max(64),
  password: z.string().min(6).max(128),
  name: z.string().trim().min(1).max(100),
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1).max(128),
  newPassword: z.string().min(6).max(128),
}).refine(
  (value) => value.currentPassword !== value.newPassword,
  { path: ['newPassword'], message: 'New password must be different' }
);
