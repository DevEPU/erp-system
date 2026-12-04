const db = require('../config/db');

async function addColumnIfMissing(table, column, definition) {
    const [cols] = await db.execute(
        `SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS
         WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?`,
        [table, column]
    );
    if (cols.length === 0) {
        await db.execute(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
        console.log(`[MIGRATION] Added ${table}.${column}`);
    }
}

async function runMigration() {
    // 1. Extend approval_types with dynamic metadata columns
    await addColumnIfMissing('approval_types', 'target_table', 'VARCHAR(100) NULL AFTER approval_name');
    await addColumnIfMissing('approval_types', 'model_class', 'VARCHAR(255) NULL AFTER target_table');
    await addColumnIfMissing('approval_types', 'ref_column', "VARCHAR(100) DEFAULT 'id' AFTER model_class");
    await addColumnIfMissing('approval_types', 'amount_column', 'VARCHAR(100) NULL AFTER ref_column');
    await addColumnIfMissing('approval_types', 'date_column', "VARCHAR(100) DEFAULT 'created_at' AFTER amount_column");
    await addColumnIfMissing('approval_types', 'status_column', "VARCHAR(100) DEFAULT 'status' AFTER date_column");
    await addColumnIfMissing('approval_types', 'pending_status', "VARCHAR(100) DEFAULT 'Waiting for Approval' AFTER status_column");
    await addColumnIfMissing('approval_types', 'approved_status', "VARCHAR(100) DEFAULT 'Approved' AFTER pending_status");
    await addColumnIfMissing('approval_types', 'rejected_status', "VARCHAR(100) DEFAULT 'Rejected' AFTER approved_status");
    await addColumnIfMissing('approval_types', 'auto_trigger', 'TINYINT(1) DEFAULT 1 AFTER rejected_status');
    await addColumnIfMissing('approval_types', 'trigger_on', "VARCHAR(30) DEFAULT 'create' AFTER auto_trigger");
    await addColumnIfMissing('approval_types', 'summary_columns', 'VARCHAR(500) NULL AFTER trigger_on');

    // 2. Extend approval_requests to distinguish Pre-Approval vs Emergency Post-Approval
    await addColumnIfMissing('approval_requests', 'request_mode', "VARCHAR(30) DEFAULT 'pre_approval' AFTER status");
    await addColumnIfMissing('approval_requests', 'notes_metadata', 'TEXT NULL AFTER request_mode');

    // 3. Create mpp_change_requests table for MPP edits & emergency overrides
    await db.execute(`
        CREATE TABLE IF NOT EXISTS mpp_change_requests (
            id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
            pro_id BIGINT UNSIGNED NOT NULL,
            request_number VARCHAR(100) NOT NULL,
            pro_code VARCHAR(100) NULL,
            change_type VARCHAR(50) DEFAULT 'edit',
            is_emergency TINYINT(1) DEFAULT 0,
            downtime_category VARCHAR(100) NULL,
            reason TEXT NULL,
            old_data LONGTEXT NULL,
            change_data LONGTEXT NULL,
            status VARCHAR(50) DEFAULT 'Pending',
            created_by BIGINT UNSIGNED NULL,
            created_at TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
            INDEX idx_mpp_cr_pro_id (pro_id),
            INDEX idx_mpp_cr_status (status)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);
    console.log('[MIGRATION] Verified mpp_change_requests table');

    // 4. Backfill metadata for existing approval_types (preserve auto_trigger = 0 on legacy custom controllers)
    const legacyConfigs = [
        {
            code: 'PR',
            target_table: 'purchases',
            model_class: 'Modules\\Purchase\\Entities\\Purchase',
            ref_column: 'reference',
            amount_column: 'total_amount',
            date_column: 'date',
            status_column: 'status',
            pending_status: 'Waiting for Approval',
            approved_status: 'Approved',
            rejected_status: 'Rejected',
            auto_trigger: 0
        },
        {
            code: 'Budget',
            target_table: 'master_budget',
            model_class: 'Modules\\Budget\\Entities\\MasterBudget',
            ref_column: 'no_budgeting',
            amount_column: 'grandtotal',
            date_column: 'bulan',
            status_column: 'status',
            pending_status: 'Waiting for Approval',
            approved_status: 'Approved',
            rejected_status: 'Rejected',
            auto_trigger: 0
        },
        {
            code: 'Sales',
            target_table: 'target_sales',
            model_class: 'Modules\\TargetSale\\Entities\\TargetSale',
            ref_column: 'reference',
            amount_column: 'target_amount',
            date_column: 'month',
            status_column: 'status',
            pending_status: 'Waiting for Approval',
            approved_status: 'Approved',
            rejected_status: 'Rejected',
            auto_trigger: 0
        },
        {
            code: 'Product',
            target_table: 'product_requests',
            model_class: 'Modules\\Product\\Entities\\ProductRequest',
            ref_column: 'product_name',
            amount_column: 'product_price',
            date_column: 'created_at',
            status_column: 'status',
            pending_status: 'Waiting for Approval',
            approved_status: 'Approved',
            rejected_status: 'Rejected',
            auto_trigger: 0
        },
        {
            code: 'PO',
            target_table: 'purchase_orders',
            model_class: 'Modules\\PurchaseOrder\\Entities\\PurchaseOrder',
            ref_column: 'reference',
            amount_column: 'total_amount',
            date_column: 'date',
            status_column: 'status',
            pending_status: 'Waiting for Approval',
            approved_status: 'Approved',
            rejected_status: 'Rejected',
            auto_trigger: 0
        },
        {
            code: 'FC',
            target_table: 'customer_forecasts',
            model_class: 'Modules\\Sales\\Entities\\CustomerForecast',
            ref_column: 'reference',
            amount_column: 'total_amount',
            date_column: 'doc_date',
            status_column: 'status',
            pending_status: 'Waiting for Approval',
            approved_status: 'Approved',
            rejected_status: 'Rejected',
            auto_trigger: 0
        },
        {
            code: 'CPO',
            target_table: 'customer_po',
            model_class: 'Modules\\Sales\\Entities\\CustomerPO',
            ref_column: 'no_po_customer',
            amount_column: 'grand_total',
            date_column: 'tanggal_po',
            status_column: 'status',
            pending_status: 'Waiting for Approval',
            approved_status: 'Approved',
            rejected_status: 'Rejected',
            auto_trigger: 0
        },
        {
            code: 'MRP',
            target_table: 'mrps',
            model_class: 'Modules\\MRP\\Entities\\MRP',
            ref_column: 'reference_code',
            amount_column: 'total_est_cost',
            date_column: 'time_frame_start',
            status_column: 'status',
            pending_status: 'Waiting for Approval',
            approved_status: 'Approved',
            rejected_status: 'Rejected',
            auto_trigger: 0
        },
        {
            code: 'INV_CHANGE',
            target_table: 'product_change_requests',
            model_class: 'Modules\\Product\\Entities\\ProductChangeRequest',
            ref_column: 'request_number',
            amount_column: null,
            date_column: 'created_at',
            status_column: 'status',
            pending_status: 'Pending',
            approved_status: 'Approved',
            rejected_status: 'Rejected',
            auto_trigger: 0
        }
    ];

    for (const cfg of legacyConfigs) {
        await db.execute(
            `UPDATE approval_types
             SET target_table = COALESCE(target_table, ?),
                 model_class = COALESCE(model_class, ?),
                 ref_column = ?,
                 amount_column = COALESCE(amount_column, ?),
                 date_column = ?,
                 status_column = COALESCE(status_column, ?),
                 pending_status = ?,
                 approved_status = ?,
                 rejected_status = ?,
                 auto_trigger = ?
             WHERE approval_code = ?`,
            [
                cfg.target_table,
                cfg.model_class,
                cfg.ref_column,
                cfg.amount_column,
                cfg.date_column,
                cfg.status_column,
                cfg.pending_status,
                cfg.approved_status,
                cfg.rejected_status,
                cfg.auto_trigger,
                cfg.code
            ]
        );
    }

    // 5. Ensure MPP Approval Type exists
    const [existingMpp] = await db.execute(
        "SELECT id FROM approval_types WHERE approval_code = 'MPP' OR target_table = 'planning_produksi' LIMIT 1"
    );

    let mppTypeId;
    if (existingMpp.length === 0) {
        const [ins] = await db.execute(
            `INSERT INTO approval_types (
                approval_code, approval_name, target_table, model_class,
                ref_column, amount_column, date_column, status_column,
                pending_status, approved_status, rejected_status,
                auto_trigger, trigger_on, summary_columns, created_at, updated_at
            ) VALUES (
                'MPP', 'MPP (Jadwal Produksi)', 'planning_produksi', 'Modules\\\\Manufacturing\\\\Entities\\\\MPP',
                'pro_code', 'target_qty', 'start_date', 'status',
                'Waiting for Approval', 'Rencana', 'Rejected',
                0, 'create_or_update', 'pro_code,machine_id,operator_lead,operator_name,shift,target_qty,start_date,end_date,downtime_reason',
                NOW(), NOW()
            )`
        );
        mppTypeId = ins.insertId;
        console.log(`[MIGRATION] Created approval_type MPP (id=${mppTypeId})`);
    } else {
        mppTypeId = existingMpp[0].id;
        await db.execute(
            `UPDATE approval_types
             SET target_table = 'planning_produksi',
                 model_class = 'Modules\\\\Manufacturing\\\\Entities\\\\MPP',
                 ref_column = 'pro_code',
                 amount_column = 'target_qty',
                 date_column = 'start_date',
                 status_column = 'status',
                 pending_status = 'Waiting for Approval',
                 approved_status = 'Rencana',
                 rejected_status = 'Rejected',
                 auto_trigger = 0,
                 trigger_on = 'create_or_update',
                 summary_columns = 'pro_code,machine_id,operator_lead,operator_name,shift,target_qty,start_date,end_date,downtime_reason'
             WHERE id = ?`,
            [mppTypeId]
        );
        console.log(`[MIGRATION] Updated existing approval_type MPP (id=${mppTypeId})`);
    }

    // 6. Seed default MPP Approval Rule if none exists yet
    const [existingMppRules] = await db.execute(
        'SELECT id FROM approval_rules WHERE approval_types_id = ? LIMIT 1',
        [mppTypeId]
    );
    if (existingMppRules.length === 0) {
        const [ruleIns] = await db.execute(
            `INSERT INTO approval_rules (approval_types_id, rule_name, is_active, created_at, updated_at)
             VALUES (?, 'MPP (Jadwal Produksi)', 1, NOW(), NOW())`,
            [mppTypeId]
        );
        const ruleId = ruleIns.insertId;
        const [lvlIns] = await db.execute(
            `INSERT INTO approval_rule_levels (approval_rules_id, level, amount_limit, is_active, created_at, updated_at)
             VALUES (?, '1', '999999999999', 1, NOW(), NOW())`,
            [ruleId]
        );
        const levelId = lvlIns.insertId;

        const [users] = await db.execute('SELECT id FROM users');
        const approverIds = [1, 13, 22, 23];
        for (const u of users) {
            await db.execute(
                `INSERT INTO approval_rule_users (approval_rule_levels_id, user_id, role, sequence, is_active, created_at, updated_at)
                 VALUES (?, ?, 'requester', 0, 1, NOW(), NOW())`,
                [levelId, u.id]
            );
        }
        for (const aid of approverIds) {
            if (users.some(u => Number(u.id) === aid)) {
                await db.execute(
                    `INSERT INTO approval_rule_users (approval_rule_levels_id, user_id, role, sequence, is_active, created_at, updated_at)
                     VALUES (?, ?, 'approver', 0, 1, NOW(), NOW())`,
                    [levelId, aid]
                );
            }
        }
        console.log(`[MIGRATION] Seeded default active Approval Rule (id=${ruleId}) for MPP`);
    }
}

if (require.main === module) {
    runMigration()
        .then(() => {
            console.log('[MIGRATION] Complete.');
            process.exit(0);
        })
        .catch((err) => {
            console.error('[MIGRATION] Error:', err);
            process.exit(1);
        });
}

module.exports = { runMigration };
