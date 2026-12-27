import { renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GameListener } from '../client/server-client';

const sockets = vi.hoisted(() => ({
  connections: [] as { url: string; path: string }[],
}));

vi.mock('socket.io-client', () => ({
  io: (url: string, options: { path: string }) => {
    sockets.connections.push({ url, path: options.path });
    return {
      on: () => undefined,
      emit: () => undefined,
      disconnect: () => undefined,
    };
  },
}));

const listener: GameListener = {
  onState: () => undefined,
  onOver: () => undefined,
  onError: () => undefined,
  onRematchOffered: () => undefined,
  onRematchStarted: () => undefined,
  onOpponentLeft: () => undefined,
};

// Loads the context in a fresh module registry, so its default client reads
// the given NODE_ENV, and returns that client with the URLs it requested.
async function defaultClientFor(nodeEnv: string) {
  vi.stubEnv('NODE_ENV', nodeEnv);
  const requests: string[] = [];
  vi.stubGlobal('fetch', (url: string) => {
    requests.push(url);
    return Promise.resolve(new Response('[]', { status: 200 }));
  });
  vi.resetModules();
  const { useServerClient } = await import('./server-client-context');
  const { result } = renderHook(() => useServerClient());
  return { client: result.current, requests };
}

describe('useServerClient default client', () => {
  beforeEach(() => {
    sockets.connections.length = 0;
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  it('calls /api and the socket on the origin the page was opened at', async () => {
    const { client, requests } = await defaultClientFor('production');

    await client.getPlayerStats();
    client.connectGame('game-1', 'token', listener);

    expect(requests).toEqual(['/api/stats/players']);
    expect(sockets.connections).toEqual([
      { url: window.location.origin, path: '/api/socket.io' },
    ]);
  });

  it('calls localhost:3001/api and its socket under npm run dev', async () => {
    const { client, requests } = await defaultClientFor('development');

    await client.getPlayerStats();
    client.connectGame('game-1', 'token', listener);

    expect(requests).toEqual(['http://localhost:3001/api/stats/players']);
    expect(sockets.connections).toEqual([
      { url: 'http://localhost:3001', path: '/api/socket.io' },
    ]);
  });
});
