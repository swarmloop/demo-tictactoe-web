# demo-tictactoe-web

The game was built by [swarmloop](https://github.com/swarmloop/swarmloop), and every change is in the pull requests. The server is [demo-tictactoe-server](https://github.com/swarmloop/demo-tictactoe-server).

![Tic-tac-toe in progress: Anna plays X and Max plays O, and it is Max's turn](docs/game-in-progress.png)

The web client of demo-tictactoe-server, built with Next.js (App Router) and MUI. The layers and mechanisms are in [ARCHITECTURE.md](ARCHITECTURE.md). The rules for changes are in [AGENTS.md](AGENTS.md).

## Run with Docker

```
docker compose up
```

This builds the web from this repository and the server from [demo-tictactoe-server](https://github.com/swarmloop/demo-tictactoe-server) on GitHub, then starts both. Open http://localhost:3000. The web answers at `/`, and the server at `/api`.

Settings live in a `.env` file, copied from `.env.example`, or in the environment:

- `GAME_PORT`: the port the game is published on. The default is 3000.
- `DOMAIN`: your domain name, for HTTPS. Run `DOMAIN=example.com docker compose --profile domain up`. The game then answers at https://example.com, with certificates from Let's Encrypt. The name must point at this host, and ports 80 and 443 must be open.

The game data is kept in a Docker volume. `docker compose down` keeps it, and `docker compose down -v` deletes it.

## Setup

Without Docker, the game runs with Node.

1. Use Node 24 (see `.nvmrc`).
2. Install the dependencies: `npm ci`.

## Run

Start demo-tictactoe-server on port 3001 with its own `npm run start:dev`. Then run:

```
npm run dev
```

The app answers on http://localhost:3000 and calls the server at http://localhost:3001/api.

## How to play

1. Open the app and type a name. There is no registration. The name and the player the server gives you are kept in the browser (`localStorage`), so you are not asked again.
2. Press **New game**. The game page shows a link to send.
3. Your friend opens the link, types a name and joins. The board appears for both of you at once.
4. Take turns: click an empty cell on your turn. Both boards follow the server in real time.
5. When the game ends, a popup says 'You won', 'You lost' or 'Draw'. **Play again** asks your opponent for a rematch, and the new game opens when they agree.
6. If your opponent leaves, a popup says 'Your opponent left the game'. **Play again** there starts a new game with a new link.

## Checks

Each check is its own command. CI runs them in this order:

1. `npm run format:check`: Prettier
2. `npm run lint`: ESLint, with size, complexity, import cycles and layers
3. `npm run typecheck`: TypeScript
4. `npm run knip`: unused files and exports
5. `npm run structure`: folder and file shape
6. `npm run test`: Vitest, in random order
7. `npm run build`: `next build`
8. `npm run smoke`: starts the built app and checks that the home page answers 200

The CI job `compose` runs only in CI, because these checks run without Docker. It builds the images, starts `docker compose up --wait`, plays a game through the compose file at two host names, restarts the stack and checks the stored stats (`npm run compose:check`).
