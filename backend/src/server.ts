import { createApp } from './app.js';
import { env } from './config/env.js';

const app = createApp();

app.listen(env.port, '0.0.0.0', () => {
  console.log(`[baqi-backend] listening on http://0.0.0.0:${env.port} (env=${env.appEnv})`);
});
