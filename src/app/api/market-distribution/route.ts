import { NextResponse } from 'next/server';
import type { ConnectionPool } from 'mssql';

// server-side API that calls dbo.Solas_CurrentSeason in the GHS_FwApps database
// and aggregates Solas Kg per Target Country.
function normalizeRowKeys(row: Record<string, unknown>) {
  const norm: Record<string, unknown> = {};
  for (const k of Object.keys(row)) {
    const key = k.replace(/\s+/g, '').toLowerCase();
    norm[key] = row[k];
  }
  return norm;
}

function errorMessage(error: unknown): string {
  return String(error instanceof Error ? error.message : error);
}

export async function GET() {
  try {
    // Use only ProduceTrack DB for Solas proc.
    const fallbackDb = 'ProduceTrack';
    let pool;
    if (process.env.SOLAS_CONN) {
      pool = await (await import('@/lib/db')).getPoolFromConnectionString(process.env.SOLAS_CONN);
      console.log('[market-api] using SOLAS_CONN connection string');
    } else {
      pool = await (await import('@/lib/db')).getPoolFromEnvOrConn('DB', fallbackDb);
      console.log('[market-api] using primary credentials; target DB=', fallbackDb);
    }

    // Try multiple candidate procedure names to tolerate naming differences
    const envProc = process.env.SOLAS_PROC;
    const candidates = [envProc, 'dbo.Solas_CurrentSeason', 'Solas_CurrentSeason'].filter(Boolean) as string[];

    // allow overriding the target DB for fully-qualified attempts
    const targetDb = process.env.SOLAS_DB || fallbackDb;

    const tryCandidates = async (p: ConnectionPool) => {
      for (const procName of candidates) {
        try {
          console.log('[market-api] trying proc:', procName);
          const res = await p.request().execute(procName);
          console.log('[market-api] succeeded with proc:', procName);
          return res;
        } catch (e: unknown) {
          const m = errorMessage(e);
          if (!m.includes('Could not find stored procedure')) {
            // unexpected error - rethrow
            throw e;
          }
          // otherwise continue to next candidate
        }
      }
      return null;
    };

    // Additionally try fully-qualified proc names (database.schema.proc) via EXEC query
    const tryFullyQualified = async (p: ConnectionPool) => {
      for (const procName of candidates) {
        try {
          // strip any leading schema if present
          const short = procName.replace(/^dbo\./i, '');
          const fq = `${targetDb}.dbo.${short}`;
          console.log('[market-api] trying fully-qualified proc via EXEC:', fq);
          const res = await p.request().query(`EXEC ${fq}`);
          console.log('[market-api] succeeded with fully-qualified proc:', fq);
          return res;
        } catch (e: unknown) {
          // continue on not-found; rethrow other errors
          const m = errorMessage(e);
          if (!m.toLowerCase().includes('could not find') && !m.toLowerCase().includes('object') && !m.toLowerCase().includes('does not')) {
            throw e;
          }
        }
      }
      return null;
    };

    let result: { recordset: Record<string, unknown>[] } | null = await tryCandidates(pool);
    if (!result) {
      // try fully-qualified on the same pool (EXEC database.schema.proc)
      result = await tryFullyQualified(pool);
    }

    // If still not found, try searching sys.procedures for similar names in the connected DB
    if (!result) {
      try {
        console.log('[market-api] searching sys.procedures for Solas/CurrentSeason candidates');
        // log current DB for diagnostics
        try {
          const dbNameRes = await pool.request().query('SELECT DB_NAME() AS currentDb');
          const currentDb = dbNameRes.recordset?.[0]?.currentDb;
          console.log('[market-api] connected DB (server reports):', currentDb);
        } catch (nerr) {
          console.warn('[market-api] DB_NAME() query failed:', errorMessage(nerr));
        }

        const searchSql = `SELECT SCHEMA_NAME(schema_id) AS schemaName, name FROM sys.procedures WHERE name LIKE '%Solas%' OR name LIKE '%CurrentSeason%'`;
        const searchRes = await pool.request().query(searchSql);
        const procRows = searchRes.recordset || [];
        console.log('[market-api] sys.procedures search returned', procRows.length, 'rows');
        if (procRows.length > 0) {
          console.log('[market-api] procedures found:', JSON.stringify(procRows, null, 2));
          const first = procRows[0];
          const qualified = `${first.schemaName}.${first.name}`;
          console.log('[market-api] found candidate proc from sys.procedures:', qualified);
          result = await pool.request().execute(qualified);
        }
      } catch (searchErr: unknown) {
        console.warn('[market-api] sys.procedures search failed:', errorMessage(searchErr));
      }
    }

    if (!result) {
      throw new Error('Solas proc not found in any candidate names or databases');
    }

    const rows = result.recordset || [];

    const totals = new Map<string, number>();
    let overall = 0;

    for (const r of rows) {
      const n = normalizeRowKeys(r);

      // keys: 'solaskg' and 'targetregion'
      const kgRaw = n['solaskg'] ?? n['kg'] ?? n['totalkg'];
      const regionRaw = n['targetregion'] ?? 'Unknown';

      const kg = Number(kgRaw) || 0;
      const region = String(regionRaw ?? 'Unknown');

      const prev = totals.get(region) || 0;
      totals.set(region, prev + kg);
      overall += kg;
    }

    const data = Array.from(totals.entries()).map(([region, sumKg]) => {
      const rounded = Math.round(sumKg * 1000) / 1000; // 3 decimals
      const pct = overall > 0 ? Math.round((rounded / overall) * 10000) / 100 : 0; // 2 decimals
      return { region, value: rounded, pct };
    });

    // sort descending by value so chart shows largest first
    data.sort((a, b) => b.value - a.value);

    return NextResponse.json(data);
  } catch (err: unknown) {
    console.error('market-distribution API error:', err);
    return new NextResponse(JSON.stringify({ error: err instanceof Error ? err.message || 'Database error' : 'Database error' }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }
}
