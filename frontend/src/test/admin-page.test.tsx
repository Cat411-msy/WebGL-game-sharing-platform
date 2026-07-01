import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AdminPage } from '../pages/AdminPage';
import { adminUserAPI, gameAPI } from '../api';

vi.mock('../api', () => ({
  gameAPI: {
    getAdminGames: vi.fn(),
    publishGamesBatch: vi.fn(),
    updateAdminGame: vi.fn(),
    offlineAdminGame: vi.fn(),
    deleteAdminGame: vi.fn(),
    clearDeletingAdminGames: vi.fn(),
  },
  ratingAPI: {
    exportRatings: vi.fn(),
  },
  adminUserAPI: {
    listTeachers: vi.fn(),
    createTeacher: vi.fn(),
    updateUserStatus: vi.fn(),
    resetUserPassword: vi.fn(),
  },
}));

const superadmin = {
  id: 1,
  studentId: 'root',
  name: 'Root',
  role: 'superadmin',
  mustChangePassword: false,
} as const;

const teacher = {
  id: 2,
  studentId: 'teacher',
  name: 'Teacher',
  role: 'teacher',
  mustChangePassword: false,
} as const;

describe('AdminPage', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(gameAPI.getAdminGames).mockResolvedValue({ data: [] } as never);
    vi.mocked(gameAPI.clearDeletingAdminGames).mockResolvedValue({ data: { deleted: [], failed: [] } } as never);
    vi.mocked(adminUserAPI.listTeachers).mockResolvedValue({ data: { teachers: [] } } as never);
  });

  it('loads existing teachers from the database for a superadmin', async () => {
    vi.mocked(adminUserAPI.listTeachers).mockResolvedValue({
      data: {
        teachers: [{
          id: 5,
          studentId: 'teacher',
          name: 'Existing Teacher',
          role: 'teacher',
          status: 'active',
          mustChangePassword: false,
        }],
      },
    } as never);

    render(
      <MemoryRouter initialEntries={['/admin?section=teachers']}>
        <AdminPage user={superadmin} />
      </MemoryRouter>
    );

    expect(await screen.findByText('Existing Teacher')).toBeInTheDocument();
    expect(adminUserAPI.listTeachers).toHaveBeenCalledTimes(1);
  });

  it('lets a superadmin create, disable, and reset a teacher account', async () => {
    vi.mocked(adminUserAPI.createTeacher).mockResolvedValue({
      data: {
        user: {
          id: 42,
          studentId: 'teacher-42',
          name: 'Teacher 42',
          role: 'teacher',
          status: 'active',
          mustChangePassword: true,
        },
      },
    } as never);
    vi.mocked(adminUserAPI.updateUserStatus).mockResolvedValue({
      data: { id: 42, status: 'disabled' },
    } as never);
    vi.mocked(adminUserAPI.resetUserPassword).mockResolvedValue({
      data: { id: 42, mustChangePassword: true },
    } as never);

    render(
      <MemoryRouter
        initialEntries={['/admin?section=teachers']}
        future={{ v7_startTransition: true, v7_relativeSplatPath: true }}
      >
        <AdminPage user={superadmin} />
      </MemoryRouter>
    );

    await userEvent.type(screen.getByLabelText('教师账号'), 'teacher-42');
    await userEvent.type(screen.getByLabelText('教师姓名'), 'Teacher 42');
    await userEvent.type(screen.getByLabelText('临时密码'), 'Temporary123!');
    await userEvent.click(screen.getByRole('button', { name: '创建教师' }));

    expect(await screen.findByText('Teacher 42')).toBeInTheDocument();
    expect(adminUserAPI.createTeacher).toHaveBeenCalledWith({
      student_id: 'teacher-42',
      name: 'Teacher 42',
      password: 'Temporary123!',
    });

    await userEvent.click(screen.getByRole('button', { name: '禁用' }));
    await waitFor(() => expect(adminUserAPI.updateUserStatus).toHaveBeenCalledWith(42, 'disabled'));
    expect(await screen.findByText('已禁用')).toBeInTheDocument();

    await userEvent.type(screen.getByLabelText('重置临时密码'), 'NewTemporary123!');
    await userEvent.click(screen.getByRole('button', { name: '重置密码' }));
    expect(adminUserAPI.resetUserPassword).toHaveBeenCalledWith(42, 'NewTemporary123!');
  });

  it('requires confirmation before a teacher publishes a reviewed game', async () => {
    vi.mocked(gameAPI.getAdminGames).mockResolvedValue({
      data: [{
        id: 9,
        title: 'Review Me',
        category: 'Puzzle',
        icon_path: '',
        description: '',
        status: 'preheat',
        author_id: 3,
      }],
    } as never);
    vi.mocked(gameAPI.publishGamesBatch).mockResolvedValue({
      data: { published: [{ id: 9, status: 'published' }], failed: [] },
    } as never);
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);

    render(
      <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <AdminPage user={teacher} />
      </MemoryRouter>
    );

    await userEvent.click(await screen.findByRole('button', { name: '发布' }));

    expect(confirm).toHaveBeenCalled();
    expect(gameAPI.publishGamesBatch).not.toHaveBeenCalled();
  });

  it('renders the review table when aggregate scores arrive as serialized numbers', async () => {
    vi.mocked(gameAPI.getAdminGames).mockResolvedValue({
      data: [{
        id: 10,
        title: 'Serialized Score Game',
        category: 'Puzzle',
        icon_path: '',
        description: '',
        status: 'preheat',
        author_id: 3,
        author_name: 'Student',
        average_score: '4.25',
      }],
    } as never);

    render(
      <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <AdminPage user={teacher} />
      </MemoryRouter>
    );

    expect(await screen.findByText('Serialized Score Game')).toBeInTheDocument();
    expect(screen.getByText('4.3')).toBeInTheDocument();
  });

  it('clears deleting games on load and refreshes the admin list', async () => {
    const publishedGame = {
      id: 12,
      title: 'Still Published',
      category: 'Puzzle',
      icon_path: '',
      description: '',
      status: 'published',
      author_id: 3,
      author_name: 'Student',
    };
    vi.mocked(gameAPI.getAdminGames)
      .mockResolvedValueOnce({
        data: [{
          id: 213,
          title: 'Stuck Deleting',
          category: 'Adventure',
          icon_path: '',
          description: '',
          status: 'deleting',
          author_id: 3,
          author_name: 'Student',
        }, publishedGame],
      } as never)
      .mockResolvedValueOnce({ data: [publishedGame] } as never);
    vi.mocked(gameAPI.clearDeletingAdminGames).mockResolvedValue({
      data: { deleted: [{ id: 213 }], failed: [] },
    } as never);

    render(
      <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <AdminPage user={teacher} />
      </MemoryRouter>
    );

    await waitFor(() => expect(gameAPI.clearDeletingAdminGames).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(gameAPI.getAdminGames).toHaveBeenCalledTimes(2));
    expect(await screen.findByText('Still Published')).toBeInTheDocument();
    expect(screen.queryByText('Stuck Deleting')).not.toBeInTheDocument();
  });

  it('lets a teacher edit, offline, and permanently delete a published game', async () => {
    vi.mocked(gameAPI.getAdminGames).mockResolvedValue({ data: [{
      id: 12, title: '原游戏', category: '动作', icon_path: '', description: '简介',
      play_instructions: 'WASD 移动并完成所有目标。', author_display_name: '原团队',
      author_name: '原团队', status: 'published', author_id: 3,
    }] } as never);
    vi.mocked(gameAPI.updateAdminGame).mockResolvedValue({ data: { id: 12 } } as never);
    vi.mocked(gameAPI.offlineAdminGame).mockResolvedValue({ data: { id: 12, status: 'offline' } } as never);
    vi.mocked(gameAPI.deleteAdminGame).mockResolvedValue({ data: { id: 12 } } as never);
    vi.spyOn(window, 'confirm').mockReturnValue(true);

    render(<MemoryRouter><AdminPage user={teacher} /></MemoryRouter>);
    await userEvent.click(await screen.findByRole('button', { name: '编辑' }));
    expect(screen.getByRole('dialog', { name: '编辑游戏' })).toBeInTheDocument();
    await userEvent.clear(screen.getByLabelText('团队名'));
    await userEvent.type(screen.getByLabelText('团队名'), '新团队');
    await userEvent.click(screen.getByRole('button', { name: '保存修改' }));
    await waitFor(() => expect(gameAPI.updateAdminGame).toHaveBeenCalled());

    await userEvent.click(screen.getByRole('button', { name: '下架' }));
    await waitFor(() => expect(gameAPI.offlineAdminGame).toHaveBeenCalledWith(12));
    await userEvent.click(screen.getByRole('button', { name: '永久删除' }));
    await waitFor(() => expect(gameAPI.deleteAdminGame).toHaveBeenCalledWith(12));
  });

  it('shows structured API errors as text when saving a game fails', async () => {
    vi.mocked(gameAPI.getAdminGames).mockResolvedValue({ data: [{
      id: 12, title: '原游戏', category: '动作', icon_path: '', description: '简介',
      play_instructions: 'WASD 移动并完成所有目标。', author_display_name: '原团队',
      author_name: '原团队', status: 'published', author_id: 3,
    }] } as never);
    vi.mocked(gameAPI.updateAdminGame).mockRejectedValue({
      response: {
        data: {
          error: {
            code: 'IMAGE_TOO_LARGE',
            message: '封面图片不能超过 20MB',
          },
        },
      },
    });

    render(<MemoryRouter><AdminPage user={teacher} /></MemoryRouter>);

    await userEvent.click(await screen.findByRole('button', { name: '编辑' }));
    await userEvent.click(screen.getByRole('button', { name: '保存修改' }));

    expect(await screen.findByText('封面图片不能超过 20MB')).toBeInTheDocument();
    expect(screen.getByRole('dialog', { name: '编辑游戏' })).toBeInTheDocument();
  });

  it('blocks oversized cover files before submitting the edit form', async () => {
    vi.mocked(gameAPI.getAdminGames).mockResolvedValue({ data: [{
      id: 12, title: '原游戏', category: '动作', icon_path: '', description: '简介',
      play_instructions: 'WASD 移动并完成所有目标。', author_display_name: '原团队',
      author_name: '原团队', status: 'published', author_id: 3,
    }] } as never);
    const oversizedCover = new File(['x'], 'large-cover.png', { type: 'image/png' });
    Object.defineProperty(oversizedCover, 'size', { value: 21 * 1024 * 1024 });

    render(<MemoryRouter><AdminPage user={teacher} /></MemoryRouter>);

    await userEvent.click(await screen.findByRole('button', { name: '编辑' }));
    await userEvent.upload(screen.getByLabelText('更换封面（可选）'), oversizedCover);
    expect(await screen.findByText('封面图片不能超过 20MB')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: '保存修改' }));

    expect(gameAPI.updateAdminGame).not.toHaveBeenCalled();
    expect(screen.getByRole('dialog', { name: '编辑游戏' })).toBeInTheDocument();
  });
});
