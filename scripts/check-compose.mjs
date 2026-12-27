// Compose check: runs in CI after `docker compose up --wait --build`. It checks
// the published port and the non-root web, plays a game through the entry
// service at two host names, restarts the stack and checks the stored stats.
// Uses socket.io-client and Node built-ins. The protocol is docs/protocol.md
// of demo-tictactoe-server.
import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { promisify } from 'node:util';
import { setTimeout as sleep } from 'node:timers/promises';
import { io } from 'socket.io-client';

const execFileAsync = promisify(execFile);
// The default GAME_PORT of compose.yml. CI runs the default.
const PORT = 3000;
const HOSTS = ['localhost', '127.0.0.1'];
const SOCKET_PATH = '/api/socket.io';
const NAMES = ['Anna', 'Max'];
// X takes 0, 1 and 2 and wins; O takes 3 and 4. Moves alternate X, O, X, O, X.
const MOVES = [0, 3, 1, 4, 2];
const POLL_INTERVAL_MS = 500;
const READY_TIMEOUT_MS = 120_000;
const REQUEST_TIMEOUT_MS = 5_000;
const EVENT_TIMEOUT_MS = 10_000;
const COMPOSE_TIMEOUT_MS = 600_000;

function origin(host) {
  return `http://${host}:${PORT}`;
}

async function compose(args) {
  return execFileAsync('docker', ['compose', ...args], {
    timeout: COMPOSE_TIMEOUT_MS,
    maxBuffer: 16 * 1024 * 1024,
  });
}

async function get(base, path) {
  return fetch(`${base}${path}`, {
    headers: { Origin: base },
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
}

async function postJson(base, path, { body, token } = {}) {
  const headers = { Origin: base };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;
  const response = await fetch(`${base}${path}`, {
    method: 'POST',
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  if (!response.ok) {
    throw new Error(`POST ${path} answered ${response.status}`);
  }
  return response.json();
}

async function expectPage(base) {
  const response = await get(base, '/');
  await response.text();
  if (response.status !== 200) {
    throw new Error(`GET ${base}/ answered ${response.status}`);
  }
}

async function expectHealth(base) {
  const response = await get(base, '/api/health');
  const body = await response.json();
  if (response.status !== 200 || body.status !== 'ok') {
    throw new Error(`GET ${base}/api/health did not answer ok`);
  }
}

async function waitUntilServing(base) {
  const deadline = Date.now() + READY_TIMEOUT_MS;
  let lastError = new Error('no answer yet');
  while (Date.now() < deadline) {
    try {
      await expectPage(base);
      await expectHealth(base);
      return;
    } catch (error) {
      lastError = error;
    }
    await sleep(POLL_INTERVAL_MS);
  }
  throw new Error(`${base} did not serve in time: ${lastError.message}`);
}

async function checkPublishedPorts() {
  const { stdout } = await compose(['config', '--format', 'json']);
  const { services } = JSON.parse(stdout);
  for (const [name, service] of Object.entries(services)) {
    const published = (service.ports ?? []).length;
    const expected = name === 'entry' ? 1 : 0;
    if (published !== expected) {
      throw new Error(
        `service ${name} publishes ${published} ports, expected ${expected}`,
      );
    }
  }
}

async function checkWebIsNotRoot() {
  const { stdout } = await compose(['exec', '-T', 'web', 'id', '-u']);
  if (Number(stdout.trim()) === 0) {
    throw new Error('the web service runs as root');
  }
}

async function createPlayer(base, name) {
  const body = { name: `${name}-${randomUUID().slice(0, 8)}` };
  return postJson(base, '/api/players', { body });
}

// Records what the socket receives, so that an event is never missed between two waits.
function openPlayer(base, token, gameId) {
  const socket = io(base, {
    path: SOCKET_PATH,
    auth: { token },
    extraHeaders: { Origin: base },
    reconnection: false,
  });
  const events = [];
  socket.on('connect', () => {
    socket.emit('game:join', { gameId });
  });
  socket.on('connect_error', (error) => {
    events.push({ name: 'connect_error', payload: error.message });
  });
  socket.onAny((name, payload) => {
    events.push({ name, payload });
  });
  return { socket, events };
}

function failureOf(events) {
  return events.find(
    (event) => event.name === 'connect_error' || event.name === 'game:error',
  );
}

async function waitForEvent(player, name, matches) {
  const deadline = Date.now() + EVENT_TIMEOUT_MS;
  while (Date.now() < deadline) {
    const failure = failureOf(player.events);
    if (failure) {
      throw new Error(
        `socket failed: ${failure.name} ${JSON.stringify(failure.payload)}`,
      );
    }
    const found = player.events.find(
      (event) => event.name === name && matches(event.payload),
    );
    if (found) return found.payload;
    await sleep(POLL_INTERVAL_MS);
  }
  throw new Error(`timed out waiting for ${name}`);
}

// Each move goes to the player whose mark is next, and the next move waits
// for the state that shows it, so the moves cannot race the turn order.
async function playMoves(gameId, x, o, activeState) {
  let state = activeState;
  for (const cell of MOVES) {
    const mover = state.nextTurn === 'X' ? x : o;
    mover.socket.emit('game:move', { gameId, cell });
    state = await waitForEvent(
      x,
      'game:state',
      (next) => next.board[cell] !== null,
    );
  }
}

async function playThroughHost(host) {
  const base = origin(host);
  await expectPage(base);
  await expectHealth(base);
  const [xPlayer, oPlayer] = await Promise.all(
    NAMES.map((name) => createPlayer(base, name)),
  );
  const game = await postJson(base, '/api/games', { token: xPlayer.token });
  await postJson(base, `/api/games/${game.id}/join`, { token: oPlayer.token });

  const x = openPlayer(base, xPlayer.token, game.id);
  const o = openPlayer(base, oPlayer.token, game.id);
  try {
    const activeState = await waitForEvent(
      x,
      'game:state',
      (state) => state.status === 'active',
    );
    await waitForEvent(o, 'game:state', (state) => state.status === 'active');
    await playMoves(game.id, x, o, activeState);
    const over = await waitForEvent(x, 'game:over', () => true);
    if (over.result !== 'win' || over.winnerId !== xPlayer.id) {
      throw new Error(`game ${game.id} on ${host} did not end with X winning`);
    }
    await waitForEvent(o, 'game:over', () => true);
    return { gameId: game.id, winnerId: xPlayer.id, host };
  } finally {
    x.socket.disconnect();
    o.socket.disconnect();
  }
}

async function checkStats(base, games) {
  const latest = await (await get(base, '/api/stats/games')).json();
  for (const game of games) {
    if (!latest.some((row) => row.id === game.gameId)) {
      throw new Error(`/api/stats/games does not list game ${game.gameId}`);
    }
  }
  const players = await (await get(base, '/api/stats/players')).json();
  for (const game of games) {
    const row = players.find((player) => player.id === game.winnerId);
    if (row?.wins !== 1) {
      throw new Error(
        `/api/stats/players does not show one win for ${game.winnerId}`,
      );
    }
  }
}

async function main() {
  await checkPublishedPorts();
  await checkWebIsNotRoot();
  await waitUntilServing(origin(HOSTS[0]));

  const games = [];
  for (const host of HOSTS) {
    games.push(await playThroughHost(host));
  }

  await compose(['down']);
  await compose(['up', '--wait']);
  await waitUntilServing(origin(HOSTS[0]));
  await checkStats(origin(HOSTS[0]), games);
  console.log(
    `compose: ${games.length} games played and kept after down and up`,
  );
}

main().catch((error) => {
  console.error(`compose: ${error.message}`);
  process.exitCode = 1;
});
