const db = require('../config/db');

async function migrate() {
  const conn = await db.getConnection();
  try {
    console.log('Running migration: add_wo_std_packaging_and_rounding...');

    // 1. Ensure std_packaging_qty and std_packaging_unit exist on products
    const [prodCols] = await conn.query('SHOW COLUMNS FROM products');
    const prodFields = new Set(prodCols.map((c) => c.Field));

    const prodAlters = [
      {
        col: 'std_packaging_qty',
        sql: 'ALTER TABLE products ADD COLUMN std_packaging_qty DECIMAL(10,2) NULL DEFAULT 0 AFTER hsn_sat_code',
      },
      {
        col: 'std_packaging_unit',
        sql: 'ALTER TABLE products ADD COLUMN std_packaging_unit VARCHAR(50) NULL AFTER std_packaging_qty',
      },
    ];

    for (const item of prodAlters) {
      if (!prodFields.has(item.col)) {
        await conn.execute(item.sql);
        console.log(`Added column products.${item.col}`);
      }
    }

    // 2. Add standard packaging & rounding-up tracking columns on work_order_materials
    const [womCols] = await conn.query('SHOW COLUMNS FROM work_order_materials');
    const womFields = new Set(womCols.map((c) => c.Field));

    const womAlters = [
      {
        col: 'qty_bom_raw',
        sql: 'ALTER TABLE work_order_materials ADD COLUMN qty_bom_raw DECIMAL(15,4) NULL AFTER product_id',
      },
      {
        col: 'use_std_packaging',
        sql: 'ALTER TABLE work_order_materials ADD COLUMN use_std_packaging TINYINT(1) NOT NULL DEFAULT 0 AFTER qty_issued',
      },
      {
        col: 'std_packaging_qty',
        sql: 'ALTER TABLE work_order_materials ADD COLUMN std_packaging_qty DECIMAL(10,2) NULL AFTER use_std_packaging',
      },
      {
        col: 'std_packaging_unit',
        sql: 'ALTER TABLE work_order_materials ADD COLUMN std_packaging_unit VARCHAR(50) NULL AFTER std_packaging_qty',
      },
      {
        col: 'is_rounded_up',
        sql: 'ALTER TABLE work_order_materials ADD COLUMN is_rounded_up TINYINT(1) NOT NULL DEFAULT 0 AFTER std_packaging_unit',
      },
    ];

    for (const item of womAlters) {
      if (!womFields.has(item.col)) {
        await conn.execute(item.sql);
        console.log(`Added column work_order_materials.${item.col}`);
      }
    }

    console.log('Migration add_wo_std_packaging_and_rounding completed successfully.');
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
