import { db } from '../../db/client.js';

export async function runExpirationSweep(recordSyncRun = true): Promise<number> {
  const { rows } = await db.query<{ id: string }>(
    `UPDATE public.job_listings
     SET is_active = FALSE
     WHERE expires_at <= NOW() AND is_active = TRUE
     RETURNING id`
  );
  const expiredDeactivated = rows.length;

  if (recordSyncRun) {
    await db.query(
      `INSERT INTO public.sync_runs (platform, fetched_count, new_inserted, expired_deactivated, status)
       VALUES ('expiration_sweeper', 0, 0, $1, 'success')`,
      [expiredDeactivated]
    );
  }

  return expiredDeactivated;
}
