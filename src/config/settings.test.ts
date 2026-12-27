import { afterEach, describe, expect, it, vi } from 'vitest';

describe('settings', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it('uses the localhost server under /api in development', async () => {
    vi.stubEnv('NODE_ENV', 'development');

    const { settings } = await import('./settings');

    expect(settings.serverUrl).toBe('http://localhost:3001/api');
  });

  it.each(['production', 'test'])(
    'calls /api on the page origin when NODE_ENV is %s',
    async (nodeEnv) => {
      vi.stubEnv('NODE_ENV', nodeEnv);

      const { settings } = await import('./settings');

      expect(settings.serverUrl).toBe('/api');
    },
  );
});
