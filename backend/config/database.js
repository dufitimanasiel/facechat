const path = require('path');
const { Pool } = require('pg');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const connectionString =
  process.env.DATABASE_URL ||
  process.env.SUPABASE_DB_URL;

if (!connectionString) {
  console.warn(
    'Warning: DATABASE_URL or SUPABASE_DB_URL not set. Add your Supabase connection string to .env'
  );
}

const pool = new Pool({
  connectionString,
  ssl: process.env.NODE_ENV === 'production' ? { rejectUnauthorized: false } : false,
  max: 10,
});

pool.on('connect', () => {
  console.log('PostgreSQL connected');
});

pool.on('error', (err) => {
  console.error('Database pool error:', err);
});

/**
 * MySQL-compatible query wrapper for existing models.
 */
async function query(sql, params = []) {
  let paramIndex = 0;
  const text = sql.replace(/\?/g, () => `$${++paramIndex}`);

  const trimmed = sql.trim();
  const isInsert = /^INSERT\s+/i.test(trimmed);
  let finalText = text;

  if (isInsert && !/RETURNING\s+/i.test(text)) {
    finalText = `${text.replace(/;\s*$/, '')} RETURNING id`;
  }

  const result = await pool.query(finalText, params);

  if (isInsert) {
    const header = {
      insertId: result.rows[0]?.id ?? null,
      affectedRows: result.rowCount,
    };
    return [header, result.fields];
  }

  return [result.rows, result.fields];
}

/**
 * Ensure the users table exists with all required columns.
 * Runs once at startup; safe to call multiple times (uses IF NOT EXISTS / ADD COLUMN IF NOT EXISTS).
 */
async function initSchema() {
  try {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS users (
        id            SERIAL PRIMARY KEY,
        username      VARCHAR(50)  UNIQUE NOT NULL,
        email         VARCHAR(255) UNIQUE NOT NULL,
        password_hash TEXT,
        full_name     VARCHAR(100),
        profile_picture TEXT,
        bio           TEXT,
        phone         VARCHAR(30),
        gender        VARCHAR(20),
        date_of_birth DATE,
        location      VARCHAR(100),
        website       VARCHAR(255),
        role          VARCHAR(20)  NOT NULL DEFAULT 'user',
        is_active     BOOLEAN      NOT NULL DEFAULT TRUE,
        is_blocked    BOOLEAN      NOT NULL DEFAULT FALSE,
        is_super_admin BOOLEAN     NOT NULL DEFAULT FALSE,
        parent_admin_id INTEGER    REFERENCES users(id) ON DELETE SET NULL,
        auth_id       TEXT,
        online_status VARCHAR(20)  DEFAULT 'offline',
        last_seen     TIMESTAMPTZ,
        created_at    TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
        updated_at    TIMESTAMPTZ  NOT NULL DEFAULT NOW()
      )
    `);

    // Add any columns that may be missing from an older schema
    const alterations = [
      `ALTER TABLE users ADD COLUMN IF NOT EXISTS password_hash TEXT`,
      `ALTER TABLE users ADD COLUMN IF NOT EXISTS profile_picture TEXT`,
      `ALTER TABLE users ADD COLUMN IF NOT EXISTS is_blocked BOOLEAN NOT NULL DEFAULT FALSE`,
      `ALTER TABLE users ADD COLUMN IF NOT EXISTS is_super_admin BOOLEAN NOT NULL DEFAULT FALSE`,
      `ALTER TABLE users ADD COLUMN IF NOT EXISTS online_status VARCHAR(20) DEFAULT 'offline'`,
      `ALTER TABLE users ADD COLUMN IF NOT EXISTS last_seen TIMESTAMPTZ`,
      `ALTER TABLE users ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`,
      `ALTER TABLE users ADD COLUMN IF NOT EXISTS auth_id TEXT`,
    ];

    for (const sql of alterations) {
      await pool.query(sql);
    }

    console.log('Database schema initialised');
  } catch (err) {
    console.error('Schema init error:', err.message);
  }
}

// Run schema init in the background so it doesn't block startup
initSchema();

module.exports = { query, pool };
