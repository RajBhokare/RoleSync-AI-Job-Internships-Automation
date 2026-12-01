import { createApp } from './app.js';
import { env } from './config/env.js';
import { db } from './db/client.js';
import { ensureDemoUserSeeded } from './db/seed.js';
import { startBackgroundWorkers } from './workers/cronWorkers.js';

async function bootstrap() {
  await db.init();
  await ensureDemoUserSeeded();
  startBackgroundWorkers();

  const app = createApp();
  app.listen(env.PORT, () => {
    console.log(`ApplyPulse API running on http://localhost:${env.PORT} (DB mode: ${db.getMode()})`);
  });
}

bootstrap().catch((err) => {
  console.error('Failed to start ApplyPulse API:', err);
  process.exit(1);
});
