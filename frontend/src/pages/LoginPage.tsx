import { useState } from 'react';
import { authAPI } from '../api';
import { mockLoginResponse } from '../api/mock';
import { LoginForm, LoginResponse, User } from '../types';

interface LoginPageProps {
  onLoginSuccess: (user: User) => void;
  useMock?: boolean;
}

const toUser = (response: LoginResponse): User => ({
  id: response.userId,
  studentId: response.studentId,
  name: response.name,
  role: response.role,
  mustChangePassword: response.mustChangePassword,
});

export function LoginPage({ onLoginSuccess, useMock = false }: LoginPageProps) {
  const [form, setForm] = useState<LoginForm>({ student_id: '', password: '' });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');
    if (!form.student_id || !form.password) {
      setError('请填写完整信息');
      return;
    }

    setLoading(true);
    try {
      const response = useMock
        ? { data: mockLoginResponse }
        : await authAPI.login(form.student_id, form.password);
      const user = toUser(response.data);
      localStorage.setItem('token', response.data.token);
      localStorage.setItem('user', JSON.stringify(user));
      onLoginSuccess(user);
      const requestedRedirect = new URLSearchParams(window.location.search).get('redirect');
      const safeRedirect = requestedRedirect?.startsWith('/') && !requestedRedirect.startsWith('//')
        ? requestedRedirect
        : '/';
      window.history.replaceState({}, '', user.mustChangePassword ? '/change-password' : safeRedirect);
      window.dispatchEvent(new PopStateEvent('popstate'));
    } catch {
      setError('登录失败，请检查账号和密码');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-primary-500 via-accent-500 to-purple-500">
      <div className="bg-white rounded-2xl shadow-2xl p-8 w-full max-w-md">
        <div className="text-center mb-8">
          <div className="w-16 h-16 bg-gradient-to-br from-primary-500 to-accent-500 rounded-xl mx-auto mb-4 flex items-center justify-center">
            <span className="text-white font-bold text-2xl">G</span>
          </div>
          <h1 className="text-2xl font-bold text-gray-800">游戏互评平台</h1>
          <p className="text-gray-500 mt-2">登录您的账户</p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="login-account" className="block text-sm font-medium text-gray-700 mb-1">账号</label>
            <input
              id="login-account"
              type="text"
              value={form.student_id}
              onChange={(event) => setForm({ ...form, student_id: event.target.value })}
              className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-primary-500 transition-colors"
              placeholder="请输入学号或教师账号"
            />
          </div>
          <div>
            <label htmlFor="login-password" className="block text-sm font-medium text-gray-700 mb-1">密码</label>
            <input
              id="login-password"
              type="password"
              value={form.password}
              onChange={(event) => setForm({ ...form, password: event.target.value })}
              className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-primary-500 transition-colors"
              placeholder="请输入密码"
            />
          </div>
          {error && <div className="text-red-500 text-sm text-center">{error}</div>}
          <button
            type="submit"
            disabled={loading}
            className="w-full py-3 bg-gradient-to-r from-primary-500 to-accent-500 text-white rounded-lg font-medium hover:from-primary-600 hover:to-accent-600 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {loading ? '登录中...' : '登录'}
          </button>
        </form>
      </div>
    </div>
  );
}
