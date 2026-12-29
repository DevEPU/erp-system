const db = require('../config/db');

async function migrate() {
  const conn = await db.getConnection();
  try {
    const [cols] = await conn.execute('SHOW COLUMNS FROM shifts');
    const colNames = new Set(cols.map(c => c.Field));

    if (!colNames.has('effective_hours')) {
      await conn.execute('ALTER TABLE shifts ADD COLUMN effective_hours DECIMAL(4,2) NOT NULL DEFAULT 7.00 AFTER end_time');
      console.log('Added effective_hours column to shifts');
    }
    if (!colNames.has('non_effective_hours')) {
      await conn.execute('ALTER TABLE shifts ADD COLUMN non_effective_hours DECIMAL(4,2) NOT NULL DEFAULT 8.00 AFTER effective_hours');
      console.log('Added non_effective_hours column to shifts');
    }
    if (!colNames.has('default_work_hour_type')) {
      await conn.execute("ALTER TABLE shifts ADD COLUMN default_work_hour_type ENUM('7_efektif', '8_overlaps') NOT NULL DEFAULT '7_efektif' AFTER non_effective_hours");
      console.log('Added default_work_hour_type column to shifts');
    }

    // Auto-set default_work_hour_type = '8_overlaps' for any existing overlaps shift
    await conn.execute(
      "UPDATE shifts SET default_work_hour_type = '8_overlaps' WHERE LOWER(name) LIKE '%overlap%' OR LOWER(COALESCE(description, '')) LIKE '%overlap%'"
    );

    console.log('Shift working hours migration complete.');
  } finally {
    conn.release();
    process.exit(0);
  }
}

migrate().catch(err => {
  console.error('Migration failed:', err);
  process.exit(1);
});
