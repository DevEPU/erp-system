const db = require('../config/db');

async function addColumnIfMissing(conn, tableName, columnName, columnDef) {
    const [cols] = await conn.execute(
        `SELECT COLUMN_NAME
         FROM INFORMATION_SCHEMA.COLUMNS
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
        // 1. Add menu_key to approval_types so selected ERP menu is persisted
        await addColumnIfMissing(conn, 'approval_types', 'menu_key', 'VARCHAR(120) NULL AFTER approval_name');

        // 2. Backfill menu_key on existing approval_types rows
        const backfillMap = [
            { key: 'purchase_request', where: "approval_code = 'PR' OR target_table = 'purchases'" },
            { key: 'master_budget', where: "approval_code = 'Budget' OR target_table = 'master_budget'" },
            { key: 'target_sales', where: "approval_code = 'Sales' OR target_table = 'target_sales'" },
            { key: 'product_requests', where: "approval_code = 'Product' OR target_table = 'product_requests'" },
            { key: 'inventory_edit', where: "approval_code = 'INV_CHANGE' OR target_table = 'product_change_requests'" },
            { key: 'purchase_orders', where: "approval_code = 'PO' OR target_table = 'purchase_orders'" },
            { key: 'customer_forecasts', where: "approval_code = 'FC' OR target_table = 'customer_forecasts'" },
            { key: 'customer_po', where: "approval_code = 'CPO' OR target_table = 'customer_po'" },
            { key: 'mrps', where: "approval_code = 'MRP' OR target_table = 'mrps'" },
            { key: 'mpp', where: "approval_code = 'MPP' OR target_table = 'planning_produksi'" },
            { key: 'inventory_add', where: "approval_code = 'INV_NEW' OR target_table = 'products'" }
        ];
        for (const item of backfillMap) {
            await conn.execute(
                `UPDATE approval_types SET menu_key = ? WHERE (menu_key IS NULL OR menu_key = '') AND (${item.where})`,
                [item.key]
            );
        }

        // 3. Ensure status column exists on common approval target tables (preserve existing rows as 'Approved')
        await addColumnIfMissing(conn, 'products', 'status', "VARCHAR(50) NULL DEFAULT 'Approved'");
        await addColumnIfMissing(conn, 'adjustments', 'status', "VARCHAR(50) NULL DEFAULT 'Approved'");
        await addColumnIfMissing(conn, 'ap_payments', 'status', "VARCHAR(50) NULL DEFAULT 'Approved'");

        console.log('[MIGRATION] add_menu_key_and_product_status completed.');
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
