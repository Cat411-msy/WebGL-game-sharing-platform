import { APIRequestContext, expect } from '@playwright/test';

export async function registerStudent(
  request: APIRequestContext,
  studentId: string,
  password: string,
  name: string
) {
  const response = await request.post('/api/auth/register', {
    data: { student_id: studentId, password, name, role: 'student' },
  });
  expect(response.status(), await response.text()).toBe(201);
  return response.json();
}

export async function login(
  request: APIRequestContext,
  studentId: string,
  password: string
) {
  const response = await request.post('/api/auth/login', {
    data: { student_id: studentId, password },
  });
  expect(response.status(), await response.text()).toBe(200);
  return response.json();
}

export const bearer = (token: string) => ({
  Authorization: `Bearer ${token}`,
});
