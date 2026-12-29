const db = require('../config/db');

async function addColumnIfMissing(conn, tableName, columnName, columnDef) {
    const [cols] = await conn.execute(
        `SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS
         WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?`,
        [tableName, columnName]
    );
    if (cols.length === 0) {
        await conn.execute(`ALTER TABLE \`${tableName}\` ADD COLUMN \`${columnName}\` ${columnDef}`);
        console.log(`[MIGRATION] Added ${tableName}.${columnName}`);
    }
}

async function migrate() {
    const conn = await db.getConnection();
    try {
        // 1. Normalize any NULL stock_condition to 'OK'
        await conn.execute("UPDATE warehouse_stocks SET stock_condition = 'OK' WHERE stock_condition IS NULL OR stock_condition = ''");

        // 2. Extend ng_disposals with source warehouse & full valuation fields
        await addColumnIfMissing(conn, 'ng_disposals', 'source_warehouse_id', 'INT NULL AFTER source_id');
        await addColumnIfMissing(conn, 'ng_disposals', 'ng_unit_cost', 'DECIMAL(18,2) DEFAULT 0 AFTER qty');
        await addColumnIfMissing(conn, 'ng_disposals', 'ng_total_value', 'DECIMAL(18,2) DEFAULT 0 AFTER ng_unit_cost');
        await addColumnIfMissing(conn, 'ng_disposals', 'qty_regrind_resin', 'DECIMAL(14,4) DEFAULT 0 AFTER regrind_product_id');
        await addColumnIfMissing(conn, 'ng_disposals', 'regrind_unit_cost', 'DECIMAL(18,2) DEFAULT 0 AFTER qty_regrind_resin');
        await addColumnIfMissing(conn, 'ng_disposals', 'regrind_total_value', 'DECIMAL(18,2) DEFAULT 0 AFTER regrind_unit_cost');
        await addColumnIfMissing(conn, 'ng_disposals', 'crusher_yield_loss_value', 'DECIMAL(18,2) DEFAULT 0 AFTER regrind_total_value');
        await addColumnIfMissing(conn, 'ng_disposals', 'journal_id', 'BIGINT NULL AFTER crusher_yield_loss_value');

        // 3. Extend crusher_logs with valuation & GL reference
        await addColumnIfMissing(conn, 'crusher_logs', 'ng_unit_cost', 'DECIMAL(18,2) DEFAULT 0 AFTER qty_ng_component');
        await addColumnIfMissing(conn, 'crusher_logs', 'ng_total_value', 'DECIMAL(18,2) DEFAULT 0 AFTER ng_unit_cost');
        await addColumnIfMissing(conn, 'crusher_logs', 'regrind_unit_cost', 'DECIMAL(18,2) DEFAULT 0 AFTER qty_regrind_resin');
        await addColumnIfMissing(conn, 'crusher_logs', 'regrind_total_value', 'DECIMAL(18,2) DEFAULT 0 AFTER regrind_unit_cost');
        await addColumnIfMissing(conn, 'crusher_logs', 'yield_loss_value', 'DECIMAL(18,2) DEFAULT 0 AFTER regrind_total_value');
        await addColumnIfMissing(conn, 'crusher_logs', 'journal_id', 'BIGINT NULL AFTER yield_loss_value');

        console.log('[MIGRATION] add_ng_crusher_valuation_columns completed.');
    } finally {
        conn.release();
    }
}

if (require.main === module) {
    migrate()
        .then(() => process.exit(0))
        .catch((err) => {
            console.error('[MIGRATION FAILED]', err);
            process.exit(1);
        });
}

module.exports = { migrate };
