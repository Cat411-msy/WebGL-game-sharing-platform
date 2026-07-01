import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { gameAPI } from '../api';
import { Navbar } from '../components/Navbar';
import { HomePage } from '../pages/HomePage';

vi.mock('../api', async () => {
  const actual = await vi.importActual<typeof import('../api')>('../api');
  return {
    ...actual,
    gameAPI: {
      ...actual.gameAPI,
      getPublishedGames: vi.fn(),
      getPreheatGames: vi.fn(),
    },
  };
});

describe('published game hub', () => {
  beforeEach(() => vi.clearAllMocks());

  it('loads only published games and renders both card actions', async () => {
    vi.mocked(gameAPI.getPublishedGames).mockResolvedValue({
      data: [{
        id: 16,
        title: 'Box World',
        category: '益智',
        icon_path: '',
        description: 'Clear every box.',
        play_instructions: 'WASD 移动角色，清空全部箱子。',
        status: 'published',
        author_id: 1,
        average_score: 4.5,
        rating_count: 2,
      }],
    } as never);

    render(<MemoryRouter><HomePage user={null} /></MemoryRouter>);

    expect(await screen.findByRole('heading', { name: 'Box World' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '立即试玩' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '查看详情' })).toBeInTheDocument();
    expect(gameAPI.getPublishedGames).toHaveBeenCalledTimes(1);
    expect(gameAPI.getPreheatGames).not.toHaveBeenCalled();
    expect(screen.queryByText('待发布游戏')).not.toBeInTheDocument();
    expect(screen.queryByText('仅展示教师已发布作品')).not.toBeInTheDocument();
    expect(screen.queryByText('1 个作品')).not.toBeInTheDocument();
  });

  it('keeps one home, upload, and login entry for guests', async () => {
    render(<MemoryRouter><Navbar user={null} onLogout={vi.fn()} /></MemoryRouter>);
    await waitFor(() => {
      expect(screen.getAllByRole('link', { name: '首页' })).toHaveLength(1);
      expect(screen.getAllByRole('link', { name: '上传游戏' })).toHaveLength(1);
      expect(screen.getAllByRole('link', { name: '登录' })).toHaveLength(1);
    });
    expect(screen.getByRole('link', { name: '上传游戏' })).toHaveAttribute(
      'href',
      '/login?redirect=/upload'
    );
    expect(screen.getByRole('img', { name: '平台品牌图标' })).toHaveAttribute('src', '/brand-icon.png');
  });
});
