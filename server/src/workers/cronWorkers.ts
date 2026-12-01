import cron from 'node-cron';
import { env } from '../config/env.js';
import { db } from '../db/client.js';
import { runAutoApplyForAllActiveUsers } from '../services/autoApplyService.js';
import { syncUserGmail } from '../services/gmailSyncService.js';
import { jobIngestionService } from '../services/jobIngestionService.js';

let started = false;

export function startBackgroundWorkers(): void {
  if (started || !env.ENABLE_CRON_WORKERS) return;
  started = true;

  if (cron.validate(env.JOB_POLL_CRON)) {
    cron.schedule(env.JOB_POLL_CRON, async () => {
      try {
        const { inserted } = await jobIngestionService.pollAllPlatforms(1);
        if (inserted.length > 0) {
          await runAutoApplyForAllActiveUsers(inserted.map((j) => j.id));
        }
      } catch (err) {
        console.error('Cron job poll error:', err);
      }
    });
  }

  if (cron.validate(env.GMAIL_SYNC_CRON)) {
    cron.schedule(env.GMAIL_SYNC_CRON, async () => {
      try {
        const { rows } = await db.query<{ user_id: string }>(
          `SELECT user_id FROM public.gmail_tokens WHERE is_connected = TRUE AND connection_mode = 'oauth'`
        );
        for (const row of rows) {
          await syncUserGmail(row.user_id).catch((e) =>
            console.error(`Gmail cron sync failed for ${row.user_id}:`, e)
          );
        }
      } catch (err) {
        console.error('Cron gmail sync error:', err);
      }
    });
  }
}
