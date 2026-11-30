// Apply after successful migrations, using the DDL owner connection.
const fs = require('node:fs/promises');
const path = require('node:path');
const {createRequire} = require('node:module');
const fromBackend = createRequire(path.resolve(__dirname, '../../backend/package.json'));
const {Client} = fromBackend('pg');

async function main() {
  const grants = await fs.readFile(path.join(__dirname, 'runtime-grants.sql'), 'utf8');
  const client = new Client({connectionString: process.env.DATABASE_URL});
  await client.connect();
  try {
    await client.query('BEGIN');
    await client.query(grants);
    await client.query('COMMIT');
  } finally {
    await client.end();
  }
}
main().catch(e => {console.error('Could not apply API privileges:', e.code || e.name); process.exitCode = 1;});

