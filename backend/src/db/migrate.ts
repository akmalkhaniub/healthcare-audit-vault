import fs from 'fs';
import path from 'path';
import { query } from './index';

async function migrate() {
  console.log('🚀 Running database migrations...');
  const schemaPath = path.join(__dirname, 'schema.sql');
  const schema = fs.readFileSync(schemaPath, 'utf8');

  try {
    await query(schema);
    console.log('✅ Migration successful!');
  } catch (err) {
    console.error('❌ Migration failed:', err);
    process.exit(1);
  }
}

if (require.main === module) {
  migrate();
}
