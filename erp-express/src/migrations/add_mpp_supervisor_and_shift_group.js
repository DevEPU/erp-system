const db = require('../config/db');

async function migrate() {
  const conn = await db.getConnection();
  try {
    const [cols] = await conn.execute('SHOW COLUMNS FROM planning_produksi');
    const colNames = new Set(cols.map(c => c.Field));

    if (!colNames.has('supervisor_name')) {
      await conn.execute('ALTER TABLE planning_produksi ADD COLUMN supervisor_name VARCHAR(255) NULL AFTER operator_lead');
      console.log('Added column supervisor_name to planning_produksi');
    } else {
      console.log('Column supervisor_name already exists on planning_produksi');
    }

    if (!colNames.has('shift_group_code')) {
      await conn.execute('ALTER TABLE planning_produksi ADD COLUMN shift_group_code VARCHAR(100) NULL AFTER shift');
      console.log('Added column shift_group_code to planning_produksi');
    } else {
      console.log('Column shift_group_code already exists on planning_produksi');
    }

    console.log('Migration complete.');
  } finally {
    conn.release();
    process.exit(0);
  }
}

migrate().catch(err => {
  console.error('Migration failed:', err);
  process.exit(1);
});
