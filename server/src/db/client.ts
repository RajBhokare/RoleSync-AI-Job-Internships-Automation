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

class DatabaseManager implements DbExecutor {
  private pgPool: Pool | null = null;
  private pglite: PGlite | null = null;
  private initialized = false;
  private mode: 'postgres' | 'pglite' = 'pglite';

  async init(options?: { memory?: boolean }): Promise<void> {
    if (this.initialized) return;

    if (env.DATABASE_URL && !options?.memory) {
      this.mode = 'postgres';
      this.pgPool = new Pool({
        connectionString: env.DATABASE_URL,
        ssl: env.DATABASE_URL.includes('supabase') || env.NODE_ENV === 'production'
          ? { rejectUnauthorized: false }
          : undefined,
      });
      await this.pgPool.query('SELECT 1');
    } else {
      this.mode = 'pglite';
      if (options?.memory) {
        this.pglite = new PGlite();
      } else {
        fs.mkdirSync(env.PGLITE_DATA_DIR, { recursive: true });
        this.pglite = new PGlite(env.PGLITE_DATA_DIR);
      }
      await this.pglite.waitReady;
    }

    if (this.pglite || this.pgPool) {
      // Automatically upgrade local job_listings table if missing RoleSync verified_apply_url column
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

    const schemaPath = path.join(WORKSPACE_ROOT, 'schema.sql');
    if (fs.existsSync(schemaPath)) {
      const schemaSql = fs.readFileSync(schemaPath, 'utf8');
      await this.execRaw(schemaSql);
    }

    // Permanently purge any synthetic/mock/unverified listings on startup
    await this.execRaw(
      `DELETE FROM public.job_listings
       WHERE is_mock = TRUE
          OR verified_apply_url IS NULL
          OR verified_apply_url NOT LIKE 'https://%'
          OR verified_apply_url LIKE '%mock%'
          OR verified_apply_url LIKE '%example.com%';`
    );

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
      return {
        rows: res.rows,
        rowCount: res.affectedRows ?? res.rows.length,
      };
    }
    throw new Error('Database not initialized');
  }

  /**
   * Executes a callback inside a transaction with PostgreSQL RLS session context
   * (`SET LOCAL app.current_user_id`) set for multi-tenant isolation.
   */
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
      return this.pglite.transaction(async (tx) => {
        await tx.query(`SELECT set_config('app.current_user_id', $1, true)`, [userId]);
        const executor: DbExecutor = {
          query: async <R = Record<string, unknown>>(sql: string, params: unknown[] = []) => {
            const res = await tx.query<R>(sql, params);
            return { rows: res.rows, rowCount: res.affectedRows ?? res.rows.length };
          },
        };
        return fn(executor);
      });
    }

    throw new Error('Database not initialized');
  }

  async close(): Promise<void> {
    if (this.pgPool) {
      await this.pgPool.end();
      this.pgPool = null;
    }
    if (this.pglite) {
      await this.pglite.close();
      this.pglite = null;
    }
    this.initialized = false;
  }
}

export const db = new DatabaseManager();
