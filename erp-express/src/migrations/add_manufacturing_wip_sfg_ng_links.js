const db = require('../config/db');

async function migrate() {
  const conn = await db.getConnection();
  try {
    console.log('Running migration: add_manufacturing_wip_sfg_ng_links...');

    // 1. Expand ng_disposals.disposal_type & source_type and crusher_logs.source_type so SFG, FG, Rework, QC_Gate, Vendor_Claim, Warehouse_Manual never fail ENUM
    await conn.execute(`ALTER TABLE ng_disposals MODIFY COLUMN disposal_type VARCHAR(50) NOT NULL DEFAULT 'WIP_Crusher'`);
    await conn.execute(`ALTER TABLE ng_disposals MODIFY COLUMN source_type VARCHAR(50) NOT NULL DEFAULT 'Production'`);
    await conn.execute(`ALTER TABLE crusher_logs MODIFY COLUMN source_type VARCHAR(50) NOT NULL DEFAULT 'Production_NG'`);

    // 2. Add explicit WIP/SFG/NG Disposal trace columns on production_outputs
    const [poCols] = await conn.query(`SHOW COLUMNS FROM production_outputs`);
    const existing = new Set(poCols.map((c) => c.Field));

    const alters = [
      { col: 'wip_product_id', sql: 'ALTER TABLE production_outputs ADD COLUMN wip_product_id BIGINT UNSIGNED NULL AFTER pro_id' },
      { col: 'sfg_product_id', sql: 'ALTER TABLE production_outputs ADD COLUMN sfg_product_id BIGINT UNSIGNED NULL AFTER wip_product_id' },
      { col: 'ng_disposal_id', sql: 'ALTER TABLE production_outputs ADD COLUMN ng_disposal_id INT NULL AFTER qty_received' },
    ];

    for (const item of alters) {
      if (!existing.has(item.col)) {
        await conn.execute(item.sql);
        console.log(`Added column production_outputs.${item.col}`);
      }
    }

    console.log('Migration add_manufacturing_wip_sfg_ng_links completed successfully.');
  } finally {
    conn.release();
  }
}

if (require.main === module) {
  migrate()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error('Migration failed:', err);
      process.exit(1);
    });
}

module.exports = migrate;
