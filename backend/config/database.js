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
  console.log('Supabase PostgreSQL connected');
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

module.exports = { query, pool };
