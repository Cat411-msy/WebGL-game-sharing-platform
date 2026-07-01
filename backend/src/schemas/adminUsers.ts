import { z } from 'zod';

export const createTeacherSchema = z.object({
  student_id: z.string().trim().min(1).max(64),
  name: z.string().trim().min(1).max(100),
  password: z.string().min(6).max(128),
});

export const updateUserStatusSchema = z.object({
  status: z.enum(['active', 'disabled']),
});

export const resetPasswordSchema = z.object({
  temporaryPassword: z.string().min(6).max(128),
});
