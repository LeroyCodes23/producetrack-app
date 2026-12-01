import sql from 'mssql';

const baseConfig: sql.config = {
  server: process.env.DB_HOST || '',
  database: process.env.DB_DATABASE || '',
  user: process.env.DB_USER || '',
  password: process.env.DB_PASSWORD || '',
  options: {
    encrypt: process.env.DB_ENCRYPT === 'true' || true,
    trustServerCertificate: process.env.DB_TRUST_CERT === 'true' || true,
  },
};

// cache pools by a key to avoid recreating connections
const pools: Record<string, sql.ConnectionPool | undefined> = {};
const pendingPools: Record<string, Promise<sql.ConnectionPool> | undefined> = {};

export async function getPool(database?: string, requestTimeout?: number): Promise<sql.ConnectionPool> {
  const dbName = database || baseConfig.database || '';
  const key = requestTimeout === undefined ? dbName : `${dbName}:timeout:${requestTimeout}`;

  if (pendingPools[key]) return pendingPools[key]!;

  const connect = async () => {
    if (pools[key]) {
      try {
        if (pools[key]!.connected) return pools[key]!;
        await pools[key]!.connect();
        return pools[key]!;
      } catch {
        pools[key] = undefined;
      }
    }

    const cfg: sql.config = { ...baseConfig, database: dbName, requestTimeout };
    const pool = requestTimeout === undefined
      ? await sql.connect(cfg)
      : await new sql.ConnectionPool(cfg).connect();
    pools[key] = pool;
    return pool;
  };
  pendingPools[key] = connect();
  try {
    return await pendingPools[key]!;
  } finally {
    pendingPools[key] = undefined;
  }
}

export default sql;

// Create a pool using environment variables with a given prefix.
// Example: prefix = 'DB2' will read DB2_HOST, DB2_DATABASE, DB2_USER, DB2_PASSWORD, DB2_ENCRYPT, DB2_TRUST_CERT
export async function getPoolFromEnv(prefix = 'DB', fallbackDatabase?: string) {
  const env = (key: string) => process.env[`${prefix}_${key}`] ?? process.env[key] ?? '';

  const cfg: sql.config = {
    server: env('HOST'),
    database: env('DATABASE') || fallbackDatabase || '',
    user: env('USER'),
    password: env('PASSWORD'),
    options: {
      encrypt: (env('ENCRYPT') === 'true') || true,
      trustServerCertificate: (env('TRUST_CERT') === 'true') || true,
    },
  };

  const dbName = cfg.database || '';
  if (!pools[dbName]) {
    const pool = await sql.connect(cfg);
    pools[dbName] = pool;
    return pool;
  }

  try {
    if (pools[dbName]!.connected) return pools[dbName]!;
    await pools[dbName]!.connect();
    return pools[dbName]!;
  } catch {
    const pool = await sql.connect(cfg);
    pools[dbName] = pool;
    return pool;
  }
}

// Create or reuse a pool using a raw connection string. Uses the connection string
// as the cache key so identical strings reuse the same pool.
export async function getPoolFromConnectionString(connStr: string): Promise<sql.ConnectionPool> {
  const key = connStr;
  if (pools[key]) {
    try {
      if (pools[key]!.connected) return pools[key]!;
      await pools[key]!.connect();
      return pools[key]!;
    } catch {
      pools[key] = undefined;
    }
  }

  const pool = await sql.connect(connStr);
  pools[key] = pool;
  return pool;
}

// Enhanced env helper: if a connection string env var exists (e.g., DB_CONN or DB2_CONN),
// it will be used before falling back to host/user/password style vars.
export async function getPoolFromEnvOrConn(prefix = 'DB', fallbackDatabase?: string) {
  const connEnv = process.env[`${prefix}_CONN`] ?? process.env['DB_CONN'] ?? '';
  if (connEnv) {
    return getPoolFromConnectionString(connEnv);
  }
  return getPoolFromEnv(prefix, fallbackDatabase);
}
