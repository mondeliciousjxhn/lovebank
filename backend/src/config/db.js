require('dotenv').config({ quiet: true });
const { Pool, types } = require('pg');
const { sslConfig, withoutSslOptions } = require('./dbSsl');

// Return DATE columns as plain 'YYYY-MM-DD' text so dates never shift between time zones.
types.setTypeParser(1082, (value) => value);

// Hosted databases (Supabase) require SSL. Locally we don't need it.
// In production SSL is on unless DB_SSL=false is set on purpose (the server refuses to start that way).
const useSsl =
  process.env.DB_SSL === 'true' ||
  (process.env.NODE_ENV === 'production' && process.env.DB_SSL !== 'false');

// Use DATABASE_URL when it exists (Supabase/Render); otherwise use separate DB_* values (local).
const connectionSettings = process.env.DATABASE_URL
  ? { connectionString: withoutSslOptions(process.env.DATABASE_URL) }
  : {
      host: process.env.DB_HOST,
      port: Number(process.env.DB_PORT) || 5432,
      database: process.env.DB_NAME,
      user: process.env.DB_USER,
      password: process.env.DB_PASSWORD,
    };

// Supabase's free plan allows a limited number of connections; DB_POOL_MAX keeps LoveBank within it.
const poolMax = Math.min(Math.max(Number(process.env.DB_POOL_MAX) || 10, 1), 20);

const pool = new Pool({
  ...connectionSettings,
  max: poolMax,
  connectionTimeoutMillis: 15000,
  idleTimeoutMillis: 30000,
  ssl: useSsl ? sslConfig() : false,
});

pool.on('error', (err) => {
  console.error('Unexpected database error:', err.message);
});

// Always pass values separately (params) to prevent SQL injection.
const query = (text, params) => pool.query(text, params);

module.exports = { pool, query };
