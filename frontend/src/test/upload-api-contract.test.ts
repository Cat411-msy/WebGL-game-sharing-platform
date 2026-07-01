import { beforeEach, describe, expect, it, vi } from 'vitest';
import axiosInstance, { gameAPI } from '../api';

describe('upload API contract', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('creates an upload session with a client request id', async () => {
    const adapter = vi.fn().mockResolvedValue({
      data: {
        uploadSessionId: 'session-1',
        region: 'oss-cn-shanghai',
        bucket: 'bucket',
        objectKey: 'game-zips/1/file.zip',
        maxSize: 10,
        expiresAt: '2026-06-21T00:00:00Z',
        credentials: {
          accessKeyId: 'id',
          accessKeySecret: 'secret',
          securityToken: 'token',
        },
      },
      status: 200,
      statusText: 'OK',
      headers: {},
      config: {},
    });
    axiosInstance.defaults.adapter = adapter;

    const response = await gameAPI.createUploadSession(1, {
      fileName: 'game.zip',
      fileSize: 10,
      clientRequestId: 'request-1',
    });

    expect(response.data.uploadSessionId).toBe('session-1');
    expect(JSON.parse(adapter.mock.calls[0][0].data)).toEqual({
      fileName: 'game.zip',
      fileSize: 10,
      clientRequestId: 'request-1',
    });
  });

  it('completes an upload using only the upload session id', async () => {
    const adapter = vi.fn().mockResolvedValue({
      data: { message: 'accepted', status: 'processing' },
      status: 202,
      statusText: 'Accepted',
      headers: {},
      config: {},
    });
    axiosInstance.defaults.adapter = adapter;

    await gameAPI.completeUpload(1, { uploadSessionId: 'session-1' });

    expect(JSON.parse(adapter.mock.calls[0][0].data)).toEqual({
      uploadSessionId: 'session-1',
    });
  });

  it('does not expose the legacy server upload method', () => {
    expect('uploadWebGL' in gameAPI).toBe(false);
  });
});
