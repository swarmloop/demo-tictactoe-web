import { io } from 'socket.io-client';
import type {
  GameListener,
  GameOver,
  GameSocket,
  GameSocketError,
  GameState,
} from './server-client';

interface SocketLike {
  on(event: string, handler: (payload: unknown) => void): unknown;
  emit(event: string, payload?: unknown): unknown;
  disconnect(): unknown;
}

type Connect = (
  url: string,
  options: { auth: { token: string }; path: string },
) => SocketLike;

interface SocketClientOptions {
  url: string;
  connect?: Connect;
}

// The origin of the server and the socket.io path below its base address.
// A base of /api is the page's own origin, so it is resolved here, when the
// socket connects, and never at module load.
function socketAddress(url: string): { origin: string; path: string } {
  const address = new URL(url, window.location.origin);
  const basePath = address.pathname.replace(/\/+$/, '');
  return { origin: address.origin, path: `${basePath}/socket.io` };
}

export function createSocketClient({
  url,
  connect = io,
}: SocketClientOptions): GameSocket {
  return {
    connectGame(gameId, token, listener: GameListener) {
      const { origin, path } = socketAddress(url);
      const socket = connect(origin, { auth: { token }, path });
      socket.on('connect', () => {
        socket.emit('game:join', { gameId });
      });
      socket.on('game:state', (game) => {
        listener.onState(game as GameState);
      });
      socket.on('game:over', (over) => {
        listener.onOver(over as GameOver);
      });
      socket.on('game:error', (error) => {
        listener.onError(error as GameSocketError);
      });
      socket.on('game:rematch-offered', () => {
        listener.onRematchOffered();
      });
      socket.on('game:rematch-started', (started) => {
        listener.onRematchStarted((started as { gameId: string }).gameId);
      });
      socket.on('game:opponent-left', () => {
        listener.onOpponentLeft();
      });
      return {
        move: (cell) => {
          socket.emit('game:move', { gameId, cell });
        },
        rematch: () => {
          socket.emit('game:rematch', { gameId });
        },
        close: () => {
          socket.disconnect();
        },
      };
    },
  };
}
