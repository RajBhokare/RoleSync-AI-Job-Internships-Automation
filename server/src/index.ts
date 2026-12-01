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
  const server = app.listen(env.PORT, () => {
    console.log(`RoleSync API running on http://localhost:${env.PORT} (DB mode: ${db.getMode()})`);
  });

  let shuttingDown = false;
  const shutdown = async (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`Received ${signal}, flushing embedded PostgreSQL cleanly...`);
    server.close(async () => {
      await db.close();
      process.exit(0);
    });
    setTimeout(async () => {
      await db.close();
      process.exit(0);
    }, 3000).unref();
  };

  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
  process.on('SIGBREAK', () => void shutdown('SIGBREAK'));
}

bootstrap().catch((err) => {
  console.error('Failed to start RoleSync API:', err);
  process.exit(1);
});
