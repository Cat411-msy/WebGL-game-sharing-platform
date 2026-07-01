import { createRef } from 'react';
import { renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { playSessionAPI } from '../api';
import { usePlaySession } from '../hooks/usePlaySession';

vi.mock('../api', () => ({
  playSessionAPI: {
    start: vi.fn(), getStatus: vi.fn(), heartbeat: vi.fn(),
    completeEvent: vi.fn(), completeLegacy: vi.fn(),
  },
}));

describe('usePlaySession', () => {
  it('loads an existing completed session on mount', async () => {
    vi.mocked(playSessionAPI.getStatus).mockResolvedValue({ data: {
      id: 'completed-session', status: 'completed', activeSeconds: 60,
      requiredSeconds: 60, canCompleteLegacy: false,
    } } as never);
    const iframeRef = createRef<HTMLIFrameElement>();
    const { result } = renderHook(() => usePlaySession({
      gameId: 1, enabled: true, iframeLoaded: false, iframeRef, playUrl: '/games/1/index.html',
    }));
    await waitFor(() => expect(playSessionAPI.getStatus).toHaveBeenCalledWith(1));
    expect(result.current.status?.status).toBe('completed');
  });
});
