// `npm run dev` runs the web beside demo-tictactoe-server on its own port.
const DEV_SERVER_URL = 'http://localhost:3001/api';
// Every other build calls /api on the address the page was opened at.
const SAME_ORIGIN_SERVER_PATH = '/api';

interface Settings {
  serverUrl: string;
}

// Read literally so that Next.js inlines NODE_ENV into the bundle at build time.
// The built app holds no server address and reads no setting for one.
export const settings: Settings = {
  serverUrl:
    process.env.NODE_ENV === 'development'
      ? DEV_SERVER_URL
      : SAME_ORIGIN_SERVER_PATH,
};
