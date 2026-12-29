const db = require('../config/db');

async function migrate() {
  const conn = await db.getConnection();
  try {
    console.log('Running migration: add_prep_warehouse_and_material_mixing...');

    // 1. Add logical warehouse PREP (MATKOM - Preparation) if not exists
    const [existingPrep] = await conn.execute(
      `SELECT id FROM warehouses WHERE short_name = 'PREP' OR code = '006' LIMIT 1`
    );
    let prepWarehouseId;
    if (existingPrep.length === 0) {
      const [res] = await conn.execute(
        `INSERT INTO warehouses (code, name, short_name, warehouse_type, description, is_transit, is_active, created_at, updated_at)
         VALUES ('006', 'Gudang Preparation (MATKOM)', 'PREP', 'INTERNAL', 'Area staging & mixing bahan baku di dalam wilayah Gudang MATKOM sebelum dikirim ke Produksi', 0, 1, NOW(), NOW())`
      );
      prepWarehouseId = res.insertId;
      console.log(`Created PREP warehouse with id=${prepWarehouseId}`);
    } else {
      prepWarehouseId = existingPrep[0].id;
      console.log(`PREP warehouse already exists with id=${prepWarehouseId}`);
    }

    // 2. Add destination_warehouse_id on material_issuances (supports MATKOM -> PREP or direct PROD)
    const [miCols] = await conn.query('SHOW COLUMNS FROM material_issuances');
    const miFields = new Set(miCols.map((c) => c.Field));
    if (!miFields.has('destination_warehouse_id')) {
      await conn.execute(
        `ALTER TABLE material_issuances ADD COLUMN destination_warehouse_id INT NULL AFTER work_order_id`
      );
      console.log('Added column material_issuances.destination_warehouse_id');
    }

    // 3. Create material_mixing_batches table
    await conn.execute(`
      CREATE TABLE IF NOT EXISTS material_mixing_batches (
        id INT AUTO_INCREMENT PRIMARY KEY,
        reference VARCHAR(100) NOT NULL UNIQUE,
        work_order_id INT NULL,
        warehouse_id INT NOT NULL,
        date DATE NOT NULL,
        target_product_id BIGINT UNSIGNED NOT NULL,
        target_qty DECIMAL(15,4) NOT NULL DEFAULT 0,
        yield_loss_qty DECIMAL(15,4) NOT NULL DEFAULT 0,
        total_cost DECIMAL(15,2) NOT NULL DEFAULT 0,
        unit_cost DECIMAL(15,4) NOT NULL DEFAULT 0,
        status VARCHAR(30) NOT NULL DEFAULT 'Prepared',
        notes TEXT NULL,
        created_by VARCHAR(100) NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        INDEX idx_mmb_wo (work_order_id),
        INDEX idx_mmb_target (target_product_id)
      )
    `);
    console.log('Ensured table material_mixing_batches');

    // 4. Create material_mixing_inputs table (supports 1-to-1 AND many-to-1)
    await conn.execute(`
      CREATE TABLE IF NOT EXISTS material_mixing_inputs (
        id INT AUTO_INCREMENT PRIMARY KEY,
        mixing_batch_id INT NOT NULL,
        source_product_id BIGINT UNSIGNED NOT NULL,
        supplier_id BIGINT UNSIGNED NULL,
        qty_used DECIMAL(15,4) NOT NULL DEFAULT 0,
        unit_cost DECIMAL(15,4) NOT NULL DEFAULT 0,
        total_cost DECIMAL(15,2) NOT NULL DEFAULT 0,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_mmi_batch (mixing_batch_id),
        INDEX idx_mmi_source (source_product_id)
      )
    `);
    console.log('Ensured table material_mixing_inputs');

    // 5. Create wo_mixing_substitutions table (used by backflush in receiveProductionOutput)
    await conn.execute(`
      CREATE TABLE IF NOT EXISTS wo_mixing_substitutions (
        id INT AUTO_INCREMENT PRIMARY KEY,
        work_order_id INT NOT NULL,
        mixing_batch_id INT NOT NULL,
        source_product_id BIGINT UNSIGNED NOT NULL,
        mixing_product_id BIGINT UNSIGNED NOT NULL,
        qty_source_converted DECIMAL(15,4) NOT NULL DEFAULT 0,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_wms_wo (work_order_id),
        INDEX idx_wms_source (source_product_id),
        INDEX idx_wms_mixing (mixing_product_id)
      )
    `);
    console.log('Ensured table wo_mixing_substitutions');

    console.log('Migration add_prep_warehouse_and_material_mixing completed successfully.');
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
