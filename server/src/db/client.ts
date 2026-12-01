import { PGlite } from '@electric-sql/pglite';
import fs from 'node:fs';
import path from 'node:path';
import { Pool, type PoolClient } from 'pg';
import { env, WORKSPACE_ROOT } from '../config/env.js';

export interface QueryResult<T = Record<string, unknown>> {
  rows: T[];
  rowCount: number;
}

export interface DbExecutor {
  query<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<QueryResult<T>>;
}

const SNAPSHOT_TABLES = [
  'users',
  'user_profiles',
  'qa_memory_vault',
  'job_listings',
  'applications',
  'application_logs',
  'gmail_tokens',
  'filtered_emails',
  'sync_runs',
] as const;

class DatabaseManager implements DbExecutor {
  private pgPool: Pool | null = null;
  private pglite: PGlite | null = null;
  private initialized = false;
  private mode: 'postgres' | 'pglite' = 'pglite';
  private memoryOnly = false;
  private snapshotTimer: ReturnType<typeof setTimeout> | null = null;
  private snapshotInFlight: Promise<void> | null = null;

  private getSnapshotPath(): string {
    return path.join(path.dirname(env.PGLITE_DATA_DIR), 'pg-snapshot.json');
  }

  private removeStaleLocks(dir: string): void {
    if (!fs.existsSync(dir)) return;
    for (const lockName of ['postmaster.pid', '.s.PGSQL.5432.lock.out', '.s.PGSQL.5432.lock']) {
      const target = path.join(dir, lockName);
      if (fs.existsSync(target)) {
        try {
          fs.rmSync(target, { force: true });
        } catch {
          // ignore
        }
      }
    }
  }

  private async openEmbeddedPglite(): Promise<void> {
    // Clean up any legacy NodeFS lock files if present, then boot PGlite in MemoryFS.
    // On Windows/Node, @electric-sql/pglite NODEFS silently drops query results after
    // background checkpoints/idle intervals and aborts on stale locks; JSON snapshot
    // persistence keeps embedded state rock-solid and fast across restarts.
    this.removeStaleLocks(env.PGLITE_DATA_DIR);
    const instance = new PGlite();
    await instance.waitReady;
    this.pglite = instance;
  }

  private async applySchemaAndCleanup(): Promise<void> {
    if (this.pglite || this.pgPool) {
      const colCheck = await this.queryRawUnsafe<{ column_name: string }>(
        `SELECT column_name FROM information_schema.columns
         WHERE table_schema = 'public' AND table_name = 'job_listings'`
      );
      if (
        colCheck.length > 0 &&
        (!colCheck.some((c) => c.column_name === 'dedupe_hash') ||
          !colCheck.some((c) => c.column_name === 'verified_apply_url'))
      ) {
        await this.execRaw(
          `DROP TABLE IF EXISTS public.filtered_emails, public.application_logs, public.applications, public.job_listings CASCADE;`
        );
      }
    }

    const dbSchemaPath = path.join(WORKSPACE_ROOT, 'database', 'schema.sql');
    const rootSchemaPath = path.join(WORKSPACE_ROOT, 'schema.sql');
    const schemaPath = fs.existsSync(dbSchemaPath) ? dbSchemaPath : rootSchemaPath;
    if (fs.existsSync(schemaPath)) {
      const schemaSql = fs.readFileSync(schemaPath, 'utf8');
      await this.execRaw(schemaSql);
    }

    await this.execRaw(`
      ALTER TABLE public.user_profiles ADD COLUMN IF NOT EXISTS watchlist_companies JSONB NOT NULL DEFAULT '[]'::jsonb;
      ALTER TABLE public.applications ADD COLUMN IF NOT EXISTS interview_round INTEGER NOT NULL DEFAULT 0;
      ALTER TABLE public.applications ADD COLUMN IF NOT EXISTS outreach_draft TEXT NOT NULL DEFAULT '';
      ALTER TABLE public.filtered_emails ADD COLUMN IF NOT EXISTS extracted_deadline TIMESTAMPTZ;
      ALTER TABLE public.filtered_emails ADD COLUMN IF NOT EXISTS deadline_label TEXT;
      ALTER TABLE public.filtered_emails ADD COLUMN IF NOT EXISTS action_link TEXT;
      ALTER TABLE public.filtered_emails ADD COLUMN IF NOT EXISTS is_read BOOLEAN NOT NULL DEFAULT FALSE;
      ALTER TABLE public.sync_runs ADD COLUMN IF NOT EXISTS dead_links_rejected INTEGER NOT NULL DEFAULT 0;
    `);

    await this.execRaw(
      `DELETE FROM public.job_listings
       WHERE is_mock = TRUE
          OR verified_apply_url IS NULL
          OR verified_apply_url NOT LIKE 'https://%'
          OR verified_apply_url LIKE '%mock%'
          OR verified_apply_url LIKE '%example.com%';`
    );
  }

  private async restoreFromSnapshot(): Promise<void> {
    const snapPath = this.getSnapshotPath();
    if (!fs.existsSync(snapPath) || !this.pglite) return;
    try {
      const raw = JSON.parse(fs.readFileSync(snapPath, 'utf8')) as Record<
        string,
        Array<Record<string, unknown>>
      >;
      for (const table of SNAPSHOT_TABLES) {
        const rows = raw[table];
        if (!Array.isArray(rows) || rows.length === 0) continue;
        for (const row of rows) {
          const cols = Object.keys(row);
          if (cols.length === 0) continue;
          const placeholders = cols.map((_, idx) => `$${idx + 1}`).join(', ');
          const colList = cols.map((c) => `"${c}"`).join(', ');
          const values = cols.map((c) => {
            const val = row[c];
            if (
              val !== null &&
              typeof val === 'object' &&
              !Array.isArray(val) &&
              !(val instanceof Date)
            ) {
              return JSON.stringify(val);
            }
            if (Array.isArray(val)) {
              // JSONB columns vs TEXT[] columns
              if (
                [
                  'skills',
                  'projects',
                  'experience',
                  'education_history',
                  'work_modes',
                  'target_roles',
                  'preferred_cities',
                  'sources',
                  'eligibility_breakdown',
                  'application_payload',
                  'metadata',
                  'resume_parsed_json',
                  'watchlist_companies',
                ].includes(c)
              ) {
                return JSON.stringify(val);
              }
              return val;
            }
            return val;
          });
          await this.pglite.query(
            `INSERT INTO public.${table} (${colList}) VALUES (${placeholders}) ON CONFLICT DO NOTHING`,
            values
          );
        }
      }
      console.log('Restored embedded PostgreSQL data cleanly from pg-snapshot.json');
    } catch (err) {
      console.warn('Snapshot restore warning:', err instanceof Error ? err.message : err);
    }
  }

  private scheduleSnapshot(): void {
    if (this.mode !== 'pglite' || this.memoryOnly || !this.pglite) return;
    if (this.snapshotTimer) clearTimeout(this.snapshotTimer);
    this.snapshotTimer = setTimeout(() => {
      void this.writeSnapshotNow();
    }, 300);
    this.snapshotTimer.unref?.();
  }

  async writeSnapshotNow(): Promise<void> {
    if (this.mode !== 'pglite' || this.memoryOnly || !this.pglite) return;
    if (this.snapshotInFlight) {
      await this.snapshotInFlight;
      return;
    }

    const run = async () => {
      if (!this.pglite) return;
      try {
        const snapPath = this.getSnapshotPath();
        fs.mkdirSync(path.dirname(snapPath), { recursive: true });
        const data: Record<string, unknown[]> = {};
        for (const table of SNAPSHOT_TABLES) {
          const res = await this.pglite.query(`SELECT * FROM public.${table}`);
          data[table] = res.rows;
        }
        const payload = JSON.stringify(data);
        const tmpPath = `${snapPath}.tmp`;
        fs.writeFileSync(tmpPath, payload);
        try {
          fs.renameSync(tmpPath, snapPath);
        } catch {
          fs.writeFileSync(snapPath, payload);
        }
      } catch (err) {
        console.warn('Snapshot write warning:', err instanceof Error ? err.message : err);
      }
    };

    this.snapshotInFlight = run().finally(() => {
      this.snapshotInFlight = null;
    });
    await this.snapshotInFlight;
  }

  async init(options?: { memory?: boolean }): Promise<void> {
    if (this.initialized) return;
    this.memoryOnly = Boolean(options?.memory);

    if (env.DATABASE_URL && !options?.memory) {
      this.mode = 'postgres';
      this.pgPool = new Pool({
        connectionString: env.DATABASE_URL,
        ssl:
          env.DATABASE_URL.includes('supabase') || env.NODE_ENV === 'production'
            ? { rejectUnauthorized: false }
            : undefined,
      });
      await this.pgPool.query('SELECT 1');
      await this.applySchemaAndCleanup();
    } else {
      this.mode = 'pglite';
      await this.openEmbeddedPglite();
      await this.applySchemaAndCleanup();
      if (!options?.memory) {
        await this.restoreFromSnapshot();
      }
    }

    this.initialized = true;
  }

  private async queryRawUnsafe<T = Record<string, unknown>>(sql: string): Promise<T[]> {
    if (this.pgPool) {
      const res = await this.pgPool.query(sql);
      return res.rows as T[];
    }
    if (this.pglite) {
      const res = await this.pglite.query<T>(sql);
      return res.rows;
    }
    return [];
  }

  getMode(): 'postgres' | 'pglite' {
    return this.mode;
  }

  async execRaw(sql: string): Promise<void> {
    if (this.pgPool) {
      await this.pgPool.query(sql);
      return;
    }
    if (this.pglite) {
      await this.pglite.exec(sql);
      return;
    }
    throw new Error('Database not initialized');
  }

  async query<T = Record<string, unknown>>(
    sql: string,
    params: unknown[] = []
  ): Promise<QueryResult<T>> {
    if (!this.initialized) {
      await this.init();
    }
    if (this.pgPool) {
      const res = await this.pgPool.query(sql, params);
      return {
        rows: res.rows as T[],
        rowCount: res.rowCount ?? res.rows.length,
      };
    }
    if (this.pglite) {
      const res = await this.pglite.query<T>(sql, params);
      if (/^\s*(INSERT|UPDATE|DELETE)\b/i.test(sql)) {
        this.scheduleSnapshot();
      }
      return {
        rows: res.rows,
        rowCount: res.affectedRows ?? res.rows.length,
      };
    }
    throw new Error('Database not initialized');
  }

  async withUserContext<T>(userId: string, fn: (tx: DbExecutor) => Promise<T>): Promise<T> {
    if (!this.initialized) {
      await this.init();
    }

    if (this.pgPool) {
      const client: PoolClient = await this.pgPool.connect();
      try {
        await client.query('BEGIN');
        await client.query(`SELECT set_config('app.current_user_id', $1, true)`, [userId]);
        const executor: DbExecutor = {
          query: async <R = Record<string, unknown>>(sql: string, params: unknown[] = []) => {
            const res = await client.query(sql, params);
            return { rows: res.rows as R[], rowCount: res.rowCount ?? res.rows.length };
          },
        };
        const result = await fn(executor);
        await client.query('COMMIT');
        return result;
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      } finally {
        client.release();
      }
    }

    if (this.pglite) {
      const out = await this.pglite.transaction(async (tx) => {
        await tx.query(`SELECT set_config('app.current_user_id', $1, true)`, [userId]);
        const executor: DbExecutor = {
          query: async <R = Record<string, unknown>>(sql: string, params: unknown[] = []) => {
            const res = await tx.query<R>(sql, params);
            return { rows: res.rows, rowCount: res.affectedRows ?? res.rows.length };
          },
        };
        return fn(executor);
      });
      this.scheduleSnapshot();
      return out;
    }

    throw new Error('Database not initialized');
  }

  async close(): Promise<void> {
    if (this.snapshotTimer) {
      clearTimeout(this.snapshotTimer);
      this.snapshotTimer = null;
    }
    if (this.pgPool) {
      await this.pgPool.end();
      this.pgPool = null;
    }
    if (this.pglite) {
      await this.writeSnapshotNow();
      await this.pglite.close();
      this.pglite = null;
    }
    this.initialized = false;
  }
}

export const db = new DatabaseManager();
