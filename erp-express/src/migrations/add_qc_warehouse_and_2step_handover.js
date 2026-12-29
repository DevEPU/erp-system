const db = require('../config/db');

async function migrate() {
  const conn = await db.getConnection();
  try {
    const [existing] = await conn.execute(
      "SELECT id, code, short_name, name FROM warehouses WHERE id = 7 OR UPPER(short_name) = 'QC' OR code = '007' LIMIT 1"
    );
    if (existing.length === 0) {
      await conn.execute(
        `INSERT INTO warehouses (id, code, short_name, name, created_at, updated_at)
         VALUES (7, '007', 'QC', 'Gudang QC Gate', NOW(), NOW())`
      );
      console.log('Created logical warehouse id=7 (007 - QC / Gudang QC Gate).');
    } else {
      console.log('QC warehouse already exists:', existing[0]);
    }
  } finally {
    conn.release();
    process.exit(0);
  }
}

migrate().catch(err => {
  console.error('Migration failed:', err);
  process.exit(1);
});
