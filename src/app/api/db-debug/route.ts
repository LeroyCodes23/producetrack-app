import { NextResponse } from 'next/server';
import type { ConnectionPool } from 'mssql';

// Temporary diagnostic route to inspect DB connectivity and available procedures.
// Returns an object with attempts for primary/DB_SENSUS/DB2 connection sources.

function errorMessage(error: unknown): string {
  return String(error instanceof Error ? error.message : error);
}

export async function GET() {
  const { getPoolFromEnvOrConn, getPoolFromConnectionString } = await import('@/lib/db');

  const results: Record<string, unknown> = {};

  async function probe(poolGetter: () => Promise<ConnectionPool>) {
    try {
      const pool = await poolGetter();
      const info: Record<string, unknown> = { ok: true };
      try {
        const dbNameRes = await pool.request().query('SELECT DB_NAME() AS currentDb, SUSER_SNAME() AS loginName, USER_NAME() AS dbUser');
        info.db = dbNameRes.recordset?.[0] || null;
      } catch (qerr) {
        info.db = { error: errorMessage(qerr) };
      }

      // look for candidate procedures
      try {
        const procNames = ['CurrentSensus', 'Solas_CurrentSeason', 'CurrentSeason', 'Solas'];
        const like = procNames.map(p => `name LIKE '%${p}%'`).join(' OR ');
        const sql = `SELECT SCHEMA_NAME(schema_id) AS schemaName, name FROM sys.procedures WHERE ${like} ORDER BY name`;
        const procs = await pool.request().query(sql);
        info.procedures = procs.recordset || [];
      } catch (perr) {
        info.procedures = { error: errorMessage(perr) };
      }

      return info;
    } catch (err) {
      return { ok: false, error: errorMessage(err) };
    }
  }

  // Primary DB (DB or DB_CONN)
  try {
    results.primary = await probe(async () => getPoolFromEnvOrConn('DB'));
  } catch (e) {
    results.primary = { ok: false, error: errorMessage(e) };
  }

  // SENSUS specific (DB_SENSUS_* or SENSUS_CONN)
  try {
    results.sensus = await probe(async () => {
      const conn = process.env.SENSUS_CONN || process.env.DB_SENSUS_CONN || process.env.DB_SENSUS_CONN;
      if (conn) return getPoolFromConnectionString(conn);
      return getPoolFromEnvOrConn('DB_SENSUS');
    });
  } catch (e) {
    results.sensus = { ok: false, error: errorMessage(e) };
  }

  // DB2 / SOLAS (DB2_CONN)
  try {
    results.db2 = await probe(async () => {
      const conn = process.env.DB2_CONN || process.env.SOLAS_CONN;
      if (conn) return getPoolFromConnectionString(conn);
      return getPoolFromEnvOrConn('DB2');
    });
  } catch (e) {
    results.db2 = { ok: false, error: errorMessage(e) };
  }

  return NextResponse.json({ time: new Date().toISOString(), results });
}
