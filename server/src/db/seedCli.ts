import { db } from './client.js';
import { ensureDemoUserSeeded } from './seed.js';

async function main() {
  await db.init();
  const demo = await ensureDemoUserSeeded();
  console.log(`Seed complete! Demo account ready: ${demo.email} (Password: DemoPass123!)`);
  await db.close();
}

main().catch((err) => {
  console.error('Seed failed:', err);
  process.exit(1);
});
