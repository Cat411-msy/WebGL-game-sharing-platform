import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../App';
import { LoginPage } from '../pages/LoginPage';
import { Navbar } from '../components/Navbar';
import { ChangePasswordPage } from '../pages/ChangePasswordPage';
import { AUTH_SESSION_INVALIDATED_EVENT, authAPI } from '../api';

vi.mock('../api', async () => {
  const actual = await vi.importActual<typeof import('../api')>('../api');
  return {
    ...actual,
    authAPI: {
      ...actual.authAPI,
      login: vi.fn(),
      changePassword: vi.fn(),
    },
  };
});

vi.mock('../pages/HomePage', () => ({
  HomePage: () => <div>home page</div>,
}));
vi.mock('../pages/AdminPage', () => ({
  AdminPage: () => <div>admin page</div>,
}));
vi.mock('../pages/UploadPage', () => ({
  UploadPage: () => <div>upload page</div>,
}));
vi.mock('../pages/PreheatPreviewPage', () => ({
  PreheatPreviewPage: () => <div>preview page</div>,
}));
vi.mock('../pages/GameDetailPage', () => ({
  GameDetailPage: () => <div>game detail page</div>,
}));

const setSession = (role: 'student' | 'teacher' | 'superadmin', mustChangePassword = false) => {
  localStorage.setItem('token', 'token');
  localStorage.setItem('user', JSON.stringify({
    id: 7,
    studentId: `${role}-1`,
    name: role,
    role,
    mustChangePassword,
  }));
};

describe('authentication and role routing', () => {
  beforeEach(() => {
    localStorage.clear();
    window.history.replaceState({}, '', '/');
    vi.clearAllMocks();
  });

  it('persists the complete login user including superadmin and password-change state', async () => {
    vi.mocked(authAPI.login).mockResolvedValue({
      data: {
        token: 'admin-token',
        role: 'superadmin',
        userId: 11,
        studentId: 'root-admin',
        name: 'Root Admin',
        mustChangePassword: true,
      },
    } as never);
    const onLoginSuccess = vi.fn();

    render(<LoginPage onLoginSuccess={onLoginSuccess} />);
    await userEvent.type(screen.getByLabelText('账号'), 'root-admin');
    await userEvent.type(screen.getByLabelText('密码'), 'TemporaryRoot123!');
    fireEvent.submit(screen.getByRole('button', { name: '登录' }).closest('form')!);

    await waitFor(() => {
      expect(JSON.parse(localStorage.getItem('user') || '{}')).toMatchObject({
        id: 11,
        studentId: 'root-admin',
        role: 'superadmin',
        mustChangePassword: true,
      });
    });
    expect(onLoginSuccess).toHaveBeenCalledWith(expect.objectContaining({
      role: 'superadmin',
      mustChangePassword: true,
    }));
  });

  it('shows teacher review and superadmin teacher-management navigation by role', () => {
    const { rerender } = render(
      <Navbar
        user={{ id: 1, studentId: 't1', name: 'Teacher', role: 'teacher', mustChangePassword: false } as never}
        onLogout={vi.fn()}
      />
    );
    expect(screen.getByRole('link', { name: '审核发布' })).toHaveAttribute('href', '/admin');
    expect(screen.queryByRole('link', { name: '教师管理' })).not.toBeInTheDocument();

    rerender(
      <Navbar
        user={{ id: 2, studentId: 'a1', name: 'Admin', role: 'superadmin', mustChangePassword: false } as never}
        onLogout={vi.fn()}
      />
    );
    expect(screen.getByRole('link', { name: '审核发布' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '教师管理' })).toHaveAttribute('href', '/admin?section=teachers');
    expect(screen.getByText('超级管理员')).toBeInTheDocument();
  });

  it('redirects students away from teacher routes', async () => {
    setSession('student');
    window.history.replaceState({}, '', '/admin');
    render(<App />);

    expect(await screen.findByText('home page')).toBeInTheDocument();
    expect(screen.queryByText('admin page')).not.toBeInTheDocument();
  });

  it('leaves protected admin routes when the API invalidates the stored session', async () => {
    setSession('teacher');
    window.history.replaceState({}, '', '/admin');
    render(<App />);

    expect(await screen.findByText('admin page')).toBeInTheDocument();

    localStorage.removeItem('token');
    localStorage.removeItem('user');
    window.history.replaceState({}, '', '/login?reason=session-expired');
    window.dispatchEvent(new Event(AUTH_SESSION_INVALIDATED_EVENT));
    window.dispatchEvent(new PopStateEvent('popstate'));

    expect(await screen.findByLabelText('账号')).toBeInTheDocument();
    expect(screen.queryByText('admin page')).not.toBeInTheDocument();
  });

  it('forces users with temporary passwords onto the password-change page', async () => {
    setSession('teacher', true);
    window.history.replaceState({}, '', '/admin');
    render(<App />);

    expect(await screen.findByRole('heading', { name: '首次登录请修改密码' })).toBeInTheDocument();
    expect(screen.queryByText('admin page')).not.toBeInTheDocument();
  });

  it('does not submit a forced password change without the current password', async () => {
    const user = {
      id: 8,
      studentId: 'teacher-8',
      name: 'Teacher',
      role: 'teacher',
      mustChangePassword: true,
    } as const;

    render(<ChangePasswordPage user={user} onPasswordChanged={vi.fn()} />);
    await userEvent.type(screen.getByLabelText('新密码'), 'NewPassword123!');
    await userEvent.type(screen.getByLabelText('确认新密码'), 'NewPassword123!');
    await userEvent.click(screen.getByRole('button', { name: '修改密码' }));

    expect(screen.getByText('请输入当前密码')).toBeInTheDocument();
    expect(authAPI.changePassword).not.toHaveBeenCalled();
  });

  it('leaves the forced password-change page after a successful update', async () => {
    setSession('student', true);
    window.history.replaceState({}, '', '/change-password');
    vi.mocked(authAPI.changePassword).mockResolvedValue({
      data: {
        message: 'Password changed',
        mustChangePassword: false,
        token: 'replacement-token',
      },
    } as never);

    render(<App />);
    await userEvent.type(screen.getByLabelText('当前密码'), 'TemporaryPassword123!');
    await userEvent.type(screen.getByLabelText('新密码'), 'PermanentPassword123!');
    await userEvent.type(screen.getByLabelText('确认新密码'), 'PermanentPassword123!');
    await userEvent.click(screen.getByRole('button', { name: '修改密码' }));

    await waitFor(() => {
      expect(localStorage.getItem('token')).toBe('replacement-token');
      expect(JSON.parse(localStorage.getItem('user') || '{}')).toMatchObject({
        mustChangePassword: false,
      });
    });
    expect(await screen.findByText('home page')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: '首次登录请修改密码' })).not.toBeInTheDocument();
  });
});
