import cron from 'node-cron';
import { env } from '../config/env.js';
import { db } from '../db/client.js';
import { runAutoApplyForAllActiveUsers } from '../services/autoApplyService.js';
import { syncUserGmail } from '../services/gmailSyncService.js';
import { runExpirationSweep } from '../services/ingestion/expirationSweeper.js';
import { jobIngestionOrchestrator } from '../services/ingestion/jobIngestionOrchestrator.js';

let started = false;

export function startBackgroundWorkers(): void {
  if (started || !env.ENABLE_CRON_WORKERS) return;
  started = true;

  // Non-expired guarantee: sweep expired listings every 30 minutes
  if (cron.validate(env.JOB_SWEEP_CRON)) {
    cron.schedule(env.JOB_SWEEP_CRON, async () => {
      try {
        await runExpirationSweep(true);
      } catch (err) {
        console.error('Cron expiration sweep error:', err);
      }
    });
  }

  // Incremental multi-platform ingestion every 2 hours
  if (cron.validate(env.JOB_INGEST_CRON)) {
    cron.schedule(env.JOB_INGEST_CRON, async () => {
      try {
        const summary = await jobIngestionOrchestrator.runFullSync({ includeLiveAdapters: true });
        if (summary.insertedJobIds.length > 0) {
          await runAutoApplyForAllActiveUsers(summary.insertedJobIds);
        }
      } catch (err) {
        console.error('Cron job ingestion error:', err);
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
