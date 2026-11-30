// Test-only snapshot. The schema and all rows are inside one rolled-back transaction.
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
const { Client } = createRequire(new URL('../../backend/package.json', import.meta.url))('pg');
const source = new URL('../../public/expert100-v2/release.json', import.meta.url);
const { payload } = JSON.parse(await readFile(source, 'utf8'));
const ddl = await readFile(new URL('../../database/migrations/001_foundation.sql', import.meta.url), 'utf8');
assert.equal(payload.entries.length, 100);
assert.equal(payload.animals.length, 100);
assert.equal(payload.categories.length, 4);
if (!process.env.TEST_DATABASE_URL) throw Error('Supply TEST_DATABASE_URL for the verification database');
const client = new Client({ connectionString: process.env.TEST_DATABASE_URL });
const schema = 'acceptance_' + randomUUID().replaceAll('-', '');
await client.connect();
try {
  await client.query('BEGIN');
  await client.query(`CREATE SCHEMA "${schema}"`);
  await client.query(`SET LOCAL search_path TO "${schema}"`);
  await client.query(ddl);
  for (const category of payload.categories) {
    await client.query('INSERT INTO animal_categories(id,name,sort_order) VALUES ($1,$2,$3)',
      [category.categoryId, category.name, category.sortOrder]);
  }
  for (const animal of payload.animals) {
    await client.query('INSERT INTO animals(id,category_id,display_number,name,sort_order) VALUES ($1,$2,$3,$4,$5)',
      [animal.animalId, animal.categoryId, animal.displayNumber, animal.name, animal.sortOrder]);
  }
  for (const entry of payload.entries) {
    await client.query('INSERT INTO official_levels(id,animal_id,name,sort_order) VALUES ($1,$2,$3,$4)',
      [entry.levelId, entry.animalId, entry.name, entry.sortOrder]);
    const levelJson = JSON.stringify(entry.level);
    const sha = createHash('sha256').update(levelJson).digest('hex');
    await client.query('INSERT INTO level_versions(level_id,version,animal_id,level_data,proof,data_sha256) VALUES($1,$2,$3,$4,$5,$6)',
      [entry.levelId, entry.version, entry.animalId, levelJson, JSON.stringify(entry.proof), sha]);
  }
  await client.query('UPDATE official_levels SET sort_order=101-sort_order');
  const { rows } = await client.query(`SELECT l.id,l.animal_id,l.sort_order,v.version,v.level_data,v.proof,a.category_id,a.display_number
    FROM official_levels l JOIN animals a ON a.id=l.animal_id JOIN level_versions v ON v.level_id=l.id AND v.animal_id=a.id
    ORDER BY l.sort_order`);
  assert.equal(rows.length, 100);
  const levels = new Map(payload.entries.map(e => [e.levelId, e]));
  const animals = new Map(payload.animals.map(a => [a.animalId, a]));
  for (const row of rows) {
    const e = levels.get(row.id);
    assert.equal(row.animal_id, e.animalId);
    assert.equal(row.sort_order, 101-e.sortOrder);
    assert.equal(row.category_id, animals.get(e.animalId).categoryId);
    assert.equal(row.display_number, animals.get(e.animalId).displayNumber);
    assert.equal(row.version, e.version);
    assert.deepEqual(row.level_data, e.level);
    assert.deepEqual(row.proof, e.proof);
  }
  await client.query('ROLLBACK');
  const { rows: [check] } = await client.query('SELECT to_regnamespace($1) IS NULL AS removed', [schema]);
  assert.equal(check.removed, true);
  console.log(JSON.stringify({ categories: 4, animalIds: animals.size, stableLevelIds: levels.size, restoredBoardsQueuesAndProofs: rows.length, reverseOrderChecked: true, rolledBack: true }));
} finally {
  await client.end();
}
