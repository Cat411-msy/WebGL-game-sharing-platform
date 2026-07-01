import { describe, expect, it } from 'vitest';
import { changePasswordSchema, registerSchema } from '../../src/schemas/auth';
import { createTeacherSchema, resetPasswordSchema } from '../../src/schemas/adminUsers';

describe('platform password length', () => {
  it('accepts six characters for every account workflow', () => {
    expect(registerSchema.safeParse({ student_id: 's1', name: '学生', password: '123456' }).success).toBe(true);
    expect(changePasswordSchema.safeParse({ currentPassword: 'old-password', newPassword: '123456' }).success).toBe(true);
    expect(createTeacherSchema.safeParse({ student_id: 't1', name: '教师', password: '123456' }).success).toBe(true);
    expect(resetPasswordSchema.safeParse({ temporaryPassword: '123456' }).success).toBe(true);
  });

  it('rejects five characters for every password creation workflow', () => {
    expect(registerSchema.safeParse({ student_id: 's1', name: '学生', password: '12345' }).success).toBe(false);
    expect(changePasswordSchema.safeParse({ currentPassword: 'old-password', newPassword: '12345' }).success).toBe(false);
    expect(createTeacherSchema.safeParse({ student_id: 't1', name: '教师', password: '12345' }).success).toBe(false);
    expect(resetPasswordSchema.safeParse({ temporaryPassword: '12345' }).success).toBe(false);
  });
});
