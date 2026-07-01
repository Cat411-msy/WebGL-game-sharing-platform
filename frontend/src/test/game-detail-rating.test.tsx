import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { gameAPI, ratingAPI } from '../api';
import { GameDetailPage } from '../pages/GameDetailPage';

vi.mock('../api', () => ({
  gameAPI: { getGameDetail: vi.fn() },
  ratingAPI: { getGameRatings: vi.fn(), submitRating: vi.fn() },
}));

vi.mock('../hooks/usePlaySession', () => ({
  usePlaySession: () => ({
    status: { status: 'completed', activeSeconds: 60 },
    error: '', start: vi.fn(), refresh: vi.fn(), completeLegacy: vi.fn(),
  }),
}));

const student = { id: 7, studentId: '122752023048', name: '茅声烨', role: 'student', mustChangePassword: false } as const;

describe('game detail three-dimensional rating', () => {
  it('renders the game description on the detail page', async () => {
    vi.mocked(gameAPI.getGameDetail).mockResolvedValue({ data: {
      id: 9, title: 'Detail Test Game', category: 'Action', icon_path: '',
      description: 'This detail page summary should be visible.',
      play_instructions: 'Use WASD to move and collect stars.', status: 'published', author_id: 1,
      author_name: 'Team One', entry_url: '/games/9/index.html', average_score: 0, rating_count: 0,
    } } as never);
    vi.mocked(ratingAPI.getGameRatings).mockResolvedValue({ data: [] } as never);

    render(
      <MemoryRouter initialEntries={['/game/9']}>
        <Routes><Route path="/game/:id" element={<GameDetailPage user={null} />} /></Routes>
      </MemoryRouter>
    );

    expect(await screen.findByText('This detail page summary should be visible.')).toBeInTheDocument();
  });

  it('shows anonymous names in the public rating list', async () => {
    vi.mocked(gameAPI.getGameDetail).mockResolvedValue({ data: {
      id: 9, title: '测试游戏', category: '动作', icon_path: '', description: '',
      play_instructions: 'WASD 移动，完成目标。', status: 'published', author_id: 1,
      author_name: '第一团队', entry_url: '/games/9/index.html', average_score: 0, rating_count: 0,
    } } as never);
    vi.mocked(ratingAPI.getGameRatings).mockResolvedValue({ data: [{
      id: 1, game_id: 9, user_id: 7, score: 5, comment: '很好玩',
      creativity_score: 5, visual_score: 5, experience_score: 5,
      rater_name: '茅声烨', user_name: '茅声烨', created_at: '2026-06-21T10:00:00.000Z',
    }] } as never);

    render(
      <MemoryRouter initialEntries={['/game/9']}>
        <Routes><Route path="/game/:id" element={<GameDetailPage user={student} />} /></Routes>
      </MemoryRouter>
    );

    expect(await screen.findByText('匿名用户')).toBeInTheDocument();
    expect(screen.queryByText('茅声烨')).not.toBeInTheDocument();
  });

  it('uses the login name and requires all dimensions plus a comment', async () => {
    vi.mocked(gameAPI.getGameDetail).mockResolvedValue({ data: {
      id: 9, title: '测试游戏', category: '动作', icon_path: '', description: '',
      play_instructions: 'WASD 移动，完成目标。', status: 'published', author_id: 1,
      author_name: '第一团队', entry_url: '/games/9/index.html', average_score: 0, rating_count: 0,
    } } as never);
    vi.mocked(ratingAPI.getGameRatings).mockResolvedValue({ data: [] } as never);
    vi.mocked(ratingAPI.submitRating).mockResolvedValue({ data: {} } as never);

    render(
      <MemoryRouter initialEntries={['/game/9']}>
        <Routes><Route path="/game/:id" element={<GameDetailPage user={student} />} /></Routes>
      </MemoryRouter>
    );

    expect(await screen.findByRole('group', { name: '玩法创意' })).toBeInTheDocument();
    expect(screen.queryByPlaceholderText('你的姓名')).not.toBeInTheDocument();
    const submit = screen.getByRole('button', { name: '提交评分' });
    expect(submit).toBeDisabled();

    await userEvent.click(screen.getByRole('button', { name: '玩法创意 5 星' }));
    await userEvent.click(screen.getByRole('button', { name: '画面表现 4 星' }));
    await userEvent.click(screen.getByRole('button', { name: '操作体验 3 星' }));
    await userEvent.type(screen.getByPlaceholderText('写下你的体验和建议'), '很好玩');
    await userEvent.click(submit);

    await waitFor(() => expect(ratingAPI.submitRating).toHaveBeenCalledWith(9, {
      creativity_score: 5, visual_score: 4, experience_score: 3, comment: '很好玩',
    }));

    expect(await screen.findByText('匿名用户')).toBeInTheDocument();
    expect(screen.queryByText(student.name)).not.toBeInTheDocument();
  });
});
