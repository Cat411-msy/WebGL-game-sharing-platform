import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { BrowserRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { gameAPI } from '../api';
import { UploadPage } from '../pages/UploadPage';
import { validateWebGLZipFile } from '../utils/webglZipPreflight';

vi.mock('../api', () => ({
  gameAPI: {
    createGame: vi.fn(),
    createUploadSession: vi.fn(),
    completeUpload: vi.fn(),
    getProcessingStatus: vi.fn(),
  },
}));

vi.mock('../utils/webglZipPreflight', () => ({
  validateWebGLZipFile: vi.fn(),
}));

describe('UploadPage retry behavior', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(validateWebGLZipFile).mockResolvedValue({ ok: true });
  });

  it('retries OSS upload against the existing draft instead of creating another game', async () => {
    vi.mocked(gameAPI.createGame).mockResolvedValue({ data: { id: 131 } } as never);
    vi.mocked(gameAPI.createUploadSession).mockRejectedValue(new Error('temporary upload failure'));

    const { container } = render(
      <BrowserRouter>
        <UploadPage user={{ id: 7, studentId: '20260007', name: '娴嬭瘯瀛︾敓', role: 'student', mustChangePassword: false }} />
      </BrowserRouter>
    );

    const inputs = container.querySelectorAll('input');
    const textareas = container.querySelectorAll('textarea');
    const fileInputs = container.querySelectorAll('input[type="file"]');
    const form = container.querySelector('form');

    fireEvent.change(inputs[0], { target: { value: 'HTTP 涓婁紶娴嬭瘯' } });
    const select = container.querySelector('select')!;
    fireEvent.change(select, { target: { value: select.querySelectorAll('option')[4].value } });
    fireEvent.change(textareas[1], { target: { value: 'WASD move, mouse shoot' } });
    fireEvent.change(fileInputs[1], {
      target: { files: [new File(['zip'], 'game.zip', { type: 'application/zip' })] },
    });

    fireEvent.submit(form!);
    await waitFor(() => expect(gameAPI.createUploadSession).toHaveBeenCalledTimes(1));
    expect(await screen.findByText(/temporary upload failure/)).toBeInTheDocument();

    fireEvent.submit(form!);
    await waitFor(() => expect(gameAPI.createUploadSession).toHaveBeenCalledTimes(2));

    expect(gameAPI.createGame).toHaveBeenCalledTimes(1);
    expect(gameAPI.createUploadSession).toHaveBeenNthCalledWith(
      2,
      131,
      expect.objectContaining({ clientRequestId: expect.any(String) })
    );
  });
  it('blocks invalid ZIPs before creating a game record', async () => {
    vi.mocked(validateWebGLZipFile).mockResolvedValue({ ok: false, error: 'invalid webgl zip' });

    const { container } = render(
      <BrowserRouter>
        <UploadPage user={{ id: 7, studentId: '20260007', name: '测试学生', role: 'student', mustChangePassword: false }} />
      </BrowserRouter>
    );

    const inputs = container.querySelectorAll('input');
    const textareas = container.querySelectorAll('textarea');
    const fileInputs = container.querySelectorAll('input[type="file"]');
    const form = container.querySelector('form');

    fireEvent.change(inputs[0], { target: { value: 'preflight failed test' } });
    const select = container.querySelector('select')!;
    fireEvent.change(select, { target: { value: select.querySelectorAll('option')[4].value } });
    fireEvent.change(textareas[1], { target: { value: 'WASD move, mouse shoot' } });
    fireEvent.change(fileInputs[1], {
      target: { files: [new File(['zip'], 'bad.zip', { type: 'application/zip' })] },
    });

    fireEvent.submit(form!);

    expect(await screen.findByText(/invalid webgl zip/)).toBeInTheDocument();
    expect(gameAPI.createGame).not.toHaveBeenCalled();
    expect(gameAPI.createUploadSession).not.toHaveBeenCalled();
  });
});
