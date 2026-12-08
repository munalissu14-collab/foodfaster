'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { neon } = require('@neondatabase/serverless');

async function migrate() {
  if (!process.env.DATABASE_URL) {
    throw new Error('DATABASE_URL is required to run migrations.');
  }

  const schema = fs.readFileSync(path.join(__dirname, '..', 'db', 'schema.sql'), 'utf8');
  const statements = schema.split(';').map(statement => statement.trim()).filter(Boolean);
  const sql = neon(process.env.DATABASE_URL);

  for (const statement of statements) {
    await sql.query(statement);
  }

  console.log(`Applied ${statements.length} idempotent database statements.`);
}

migrate().catch(error => {
  console.error('Database migration failed:', error.message);
  process.exitCode = 1;
});
