import { describe, expect, it, vi } from 'vitest';

describe('app module', () => {
  it('exports createApp without listening during import', async () => {
    const listen = vi.fn();

    vi.doMock('express', async () => {
      const actual = await vi.importActual<typeof import('express')>('express');
      const factory = () => {
        const app = actual.default();
        app.listen = listen as typeof app.listen;
        return app;
      };

      Object.assign(factory, actual.default);

      return { ...actual, default: factory };
    });

    const appModule = await import('../src/app');

    expect(appModule.createApp).toBeTypeOf('function');
    expect(listen).not.toHaveBeenCalled();
  });
});
