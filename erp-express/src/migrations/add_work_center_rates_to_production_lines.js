const db = require('../config/db');

async function migrate() {
  const conn = await db.getConnection();
  try {
    const [cols] = await conn.execute('SHOW COLUMNS FROM production_lines');
    const colNames = new Set(cols.map(c => c.Field));

    if (!colNames.has('labor_rate')) {
      await conn.execute('ALTER TABLE production_lines ADD COLUMN labor_rate DECIMAL(15,2) NOT NULL DEFAULT 0.00 AFTER description');
      console.log('Added labor_rate column to production_lines');
    } else {
      console.log('labor_rate column already exists');
    }

    if (!colNames.has('overhead_rate')) {
      await conn.execute('ALTER TABLE production_lines ADD COLUMN overhead_rate DECIMAL(15,2) NOT NULL DEFAULT 0.00 AFTER labor_rate');
      console.log('Added overhead_rate column to production_lines');
    } else {
      console.log('overhead_rate column already exists');
    }

    console.log('Work Center migration complete.');
  } finally {
    conn.release();
    process.exit(0);
  }
}

migrate().catch(err => {
  console.error('Migration failed:', err);
  process.exit(1);
});
