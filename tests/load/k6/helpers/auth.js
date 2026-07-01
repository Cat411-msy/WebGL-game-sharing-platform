import http from 'k6/http';

export const login = (baseUrl, studentId, password) => {
  const response = http.post(
    `${baseUrl}/api/auth/login`,
    JSON.stringify({ student_id: studentId, password }),
    { headers: { 'Content-Type': 'application/json' } }
  );

  if (response.status !== 200) {
    throw new Error(`login failed for ${studentId}: ${response.status}`);
  }

  return response.json('token');
};
