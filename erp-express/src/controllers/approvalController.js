const db = require('../config/db');
const approvalService = require('../services/approvalService');
const { APPROVAL_MENU_PRESETS } = require('../config/approvalMenus');

let menuSchemaEnsured = false;
async function ensureMenuSchema() {
    if (menuSchemaEnsured) return;
    try {
        const [cols] = await db.execute(
            `SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS
             WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'approval_types' AND COLUMN_NAME = 'menu_key'`
        );
        if (cols.length === 0) {
            await db.execute('ALTER TABLE approval_types ADD COLUMN menu_key VARCHAR(120) NULL AFTER approval_name');
        }
        menuSchemaEnsured = true;
    } catch (e) {
        console.error('[APPROVAL] Failed ensuring menu_key column:', e.message);
    }
}

function getPresetByKey(menuKey) {
    if (!menuKey) return null;
    return APPROVAL_MENU_PRESETS.find((p) => p.menu_key === menuKey) || null;
}

// Utility function for BigInt serialization
const serialize = (data) => JSON.parse(JSON.stringify(data, (key, value) =>
    typeof value === 'bigint' ? value.toString() : value
));

exports.getApprovalTypes = async (req, res) => {
    try {
        await ensureMenuSchema();
        const [rows] = await db.execute('SELECT * FROM approval_types ORDER BY id DESC');
        const enriched = rows.map((row) => {
            const preset =
                (row.menu_key && APPROVAL_MENU_PRESETS.find((p) => p.menu_key === row.menu_key)) ||
                APPROVAL_MENU_PRESETS.find((p) => p.target_table === row.target_table) ||
                null;
            return {
                ...row,
                menu_label: preset?.label || null,
                menu_module: preset?.module || null
            };
        });
        return res.json({ data: serialize(enriched) });
    } catch (error) { res.status(500).json({ message: error.message }); }
};

exports.getDatabaseTablesSchema = async (req, res) => {
    try {
        const schemaMap = await approvalService.getSchemaMap(db);
        const hiddenPrefixes = ['migrations', 'failed_jobs', 'password_resets', 'personal_access_tokens'];
        const tables = Object.keys(schemaMap)
            .filter(name => !hiddenPrefixes.includes(name))
            .sort()
            .map(name => ({
                name,
                columns: schemaMap[name]
            }));
        return res.json({ success: true, tables });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

exports.getApprovalMenuPresets = async (req, res) => {
    try {
        await ensureMenuSchema();
        const schemaMap = await approvalService.getSchemaMap(db);
        const menus = APPROVAL_MENU_PRESETS
            .filter((preset) => Boolean(schemaMap[preset.target_table]))
            .map((preset) => ({
                ...preset,
                columns: schemaMap[preset.target_table] || []
            }));
        return res.json({ success: true, menus });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

exports.createApprovalType = async (req, res) => {
    await ensureMenuSchema();
    const body = req.body || {};
    const preset = getPresetByKey(body.menu_key);
    const approval_code = body.approval_code || preset?.approval_code;
    const approval_name = body.approval_name || preset?.approval_name;
    const menu_key = body.menu_key || preset?.menu_key || null;
    const target_table = body.target_table !== undefined ? body.target_table : preset?.target_table;
    const model_class = body.model_class;
    const ref_column = body.ref_column ?? preset?.ref_column;
    const amount_column = body.amount_column !== undefined ? body.amount_column : preset?.amount_column;
    const date_column = body.date_column ?? preset?.date_column;
    const status_column = body.status_column !== undefined ? body.status_column : preset?.status_column;
    const pending_status = body.pending_status ?? preset?.pending_status;
    const approved_status = body.approved_status ?? preset?.approved_status;
    const rejected_status = body.rejected_status ?? preset?.rejected_status;
    const auto_trigger = body.auto_trigger !== undefined ? body.auto_trigger : preset?.auto_trigger;
    const trigger_on = body.trigger_on ?? preset?.trigger_on;
    const summary_columns = body.summary_columns !== undefined ? body.summary_columns : preset?.summary_columns;

    try {
        if (!approval_code || !approval_name) {
            return res.status(400).json({ message: 'approval_code and approval_name are required' });
        }

        if (target_table) {
            const schemaMap = await approvalService.getSchemaMap(db);
            if (!schemaMap[target_table]) {
                return res.status(400).json({ message: `Tabel '${target_table}' tidak ditemukan di database.` });
            }
            if (status_column === 'status' && !schemaMap[target_table].some((c) => c.name === 'status')) {
                try {
                    await db.execute(`ALTER TABLE \`${target_table}\` ADD COLUMN \`status\` VARCHAR(50) NULL DEFAULT 'Approved'`);
                    approvalService.invalidateSchemaCache?.();
                } catch (alterErr) {
                    console.warn(`[APPROVAL] Could not add status column to ${target_table}:`, alterErr.message);
                }
            }
        }

        const [result] = await db.execute(
            `INSERT INTO approval_types (
                approval_code, approval_name, menu_key, target_table, model_class,
                ref_column, amount_column, date_column, status_column,
                pending_status, approved_status, rejected_status,
                auto_trigger, trigger_on, summary_columns,
                created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW(), NOW())`,
            [
                approval_code.trim(),
                approval_name.trim(),
                menu_key || null,
                target_table || null,
                model_class || approval_name.trim(),
                ref_column || 'id',
                amount_column || null,
                date_column || 'created_at',
                status_column || null,
                pending_status || 'Waiting for Approval',
                approved_status || 'Approved',
                rejected_status || 'Rejected',
                auto_trigger !== undefined ? (auto_trigger ? 1 : 0) : (target_table ? 1 : 0),
                trigger_on || 'create',
                summary_columns || null
            ]
        );
        return res.status(201).json({ message: 'Type created', id: result.insertId });
    } catch (error) { res.status(500).json({ message: error.message }); }
};

exports.updateApprovalType = async (req, res) => {
    await ensureMenuSchema();
    const { id } = req.params;
    const body = req.body || {};
    const preset = getPresetByKey(body.menu_key);
    const approval_code = body.approval_code || preset?.approval_code;
    const approval_name = body.approval_name || preset?.approval_name;
    const menu_key = body.menu_key !== undefined ? (body.menu_key || null) : undefined;
    const target_table = body.target_table !== undefined ? body.target_table : preset?.target_table;
    const model_class = body.model_class;
    const ref_column = body.ref_column ?? preset?.ref_column;
    const amount_column = body.amount_column !== undefined ? body.amount_column : preset?.amount_column;
    const date_column = body.date_column ?? preset?.date_column;
    const status_column = body.status_column !== undefined ? body.status_column : preset?.status_column;
    const pending_status = body.pending_status ?? preset?.pending_status;
    const approved_status = body.approved_status ?? preset?.approved_status;
    const rejected_status = body.rejected_status ?? preset?.rejected_status;
    const auto_trigger = body.auto_trigger !== undefined ? body.auto_trigger : preset?.auto_trigger;
    const trigger_on = body.trigger_on ?? preset?.trigger_on;
    const summary_columns = body.summary_columns !== undefined ? body.summary_columns : preset?.summary_columns;

    try {
        if (!approval_code || !approval_name) {
            return res.status(400).json({ message: 'approval_code and approval_name are required' });
        }

        if (target_table) {
            const schemaMap = await approvalService.getSchemaMap(db);
            if (!schemaMap[target_table]) {
                return res.status(400).json({ message: `Tabel '${target_table}' tidak ditemukan di database.` });
            }
            if (status_column === 'status' && !schemaMap[target_table].some((c) => c.name === 'status')) {
                try {
                    await db.execute(`ALTER TABLE \`${target_table}\` ADD COLUMN \`status\` VARCHAR(50) NULL DEFAULT 'Approved'`);
                    approvalService.invalidateSchemaCache?.();
                } catch (alterErr) {
                    console.warn(`[APPROVAL] Could not add status column to ${target_table}:`, alterErr.message);
                }
            }
        }

        await db.execute(
            `UPDATE approval_types SET
                approval_code = ?,
                approval_name = ?,
                menu_key = COALESCE(?, menu_key),
                target_table = ?,
                model_class = COALESCE(?, model_class),
                ref_column = ?,
                amount_column = ?,
                date_column = ?,
                status_column = ?,
                pending_status = ?,
                approved_status = ?,
                rejected_status = ?,
                auto_trigger = ?,
                trigger_on = ?,
                summary_columns = ?,
                updated_at = NOW()
             WHERE id = ?`,
            [
                approval_code.trim(),
                approval_name.trim(),
                menu_key !== undefined ? menu_key : null,
                target_table || null,
                model_class || null,
                ref_column || 'id',
                amount_column || null,
                date_column || 'created_at',
                status_column || null,
                pending_status || 'Waiting for Approval',
                approved_status || 'Approved',
                rejected_status || 'Rejected',
                auto_trigger !== undefined ? (auto_trigger ? 1 : 0) : 0,
                trigger_on || 'create',
                summary_columns || null,
                id
            ]
        );
        return res.json({ message: 'Type updated' });
    } catch (error) { res.status(500).json({ message: error.message }); }
};

exports.deleteApprovalType = async (req, res) => {
    const { id } = req.params;
    try {
        const [reqRows] = await db.execute('SELECT COUNT(*) as cnt FROM approval_requests WHERE approval_types_id = ?', [id]);
        if (reqRows[0].cnt > 0) {
            return res.status(400).json({ message: 'Tidak dapat menghapus Approval Type yang sudah memiliki riwayat Approval Request.' });
        }
        const [ruleRows] = await db.execute('SELECT COUNT(*) as cnt FROM approval_rules WHERE approval_types_id = ?', [id]);
        if (ruleRows[0].cnt > 0) {
            return res.status(400).json({ message: 'Hapus terlebih dahulu Approval Rules yang menggunakan tipe ini.' });
        }
        await db.execute('DELETE FROM approval_types WHERE id = ?', [id]);
        return res.json({ message: 'Type deleted' });
    } catch (error) { res.status(500).json({ message: error.message }); }
};

exports.getApprovalRules = async (req, res) => {
    try {
        const [rules] = await db.execute('SELECT ar.*, t.approval_name FROM approval_rules ar LEFT JOIN approval_types t ON ar.approval_types_id = t.id ORDER BY id DESC');
        
        // Fetch nested levels and users for each rule
        const rulesWithTypes = rules.map(rule => ({
            ...rule,
            type: {
                id: rule.approval_types_id,
                approval_name: rule.approval_name
            }
        }));

        for (let rule of rulesWithTypes) {
            const [levels] = await db.execute('SELECT * FROM approval_rule_levels WHERE approval_rules_id = ? ORDER BY level ASC', [rule.id]);
            for (let level of levels) {
                const [users] = await db.execute('SELECT * FROM approval_rule_users WHERE approval_rule_levels_id = ?', [level.id]);
                level.users = users;
            }
            rule.levels = levels;
        }

        return res.json({ data: serialize(rulesWithTypes) });
    } catch (error) { 
        console.error('getApprovalRules error:', error);
        res.status(500).json({ message: error.message }); 
    }
};

exports.getApprovalRulesFormData = async (req, res) => {
    try {
        const [types] = await db.execute('SELECT * FROM approval_types ORDER BY approval_name ASC');
        const [users] = await db.execute('SELECT id, name FROM users ORDER BY name ASC');
        return res.json({ types: serialize(types), users: serialize(users) });
    } catch (error) { res.status(500).json({ message: error.message }); }
};

// --- SHARED DYNAMIC METADATA HELPERS ---

const LEGACY_TYPE_ALIASES = {
    'budget': ['Modules\\Budget\\Entities\\MasterBudget', 'Master Budget'],
    'purchase': ['Modules\\Purchase\\Entities\\Purchase', 'Purchase Request', 'Over Budget'],
    'target': ['Modules\\TargetSale\\Entities\\TargetSale', 'Target Sales'],
    'product': ['Modules\\Product\\Entities\\ProductRequest', 'Product Request'],
    'inv_change': ['Modules\\Product\\Entities\\ProductChangeRequest', 'Master Inventory', 'Perubahan Master Data Inventory', 'Product Change Request'],
    'mrp': ['Modules\\MRP\\Entities\\MRP', 'Modules\\\\MRP\\\\Entities\\\\MRP', 'MRP'],
    'mpp': ['Modules\\Manufacturing\\Entities\\MPP', 'Modules\\Manufacturing\\Entities\\MPPChangeRequest', 'MPP', 'MPP (Jadwal Produksi)', 'MPP Change Request'],
    'mpp_change': ['Modules\\Manufacturing\\Entities\\MPPChangeRequest', 'MPP Change Request']
};

const LEGACY_TABLE_MAP = {
    'Modules\\Budget\\Entities\\MasterBudget': { table: 'master_budget', col: 'no_budgeting', includes: 'details', dateField: 'bulan' },
    'Master Budget': { table: 'master_budget', col: 'no_budgeting', includes: 'details', dateField: 'bulan' },
    'Modules\\Purchase\\Entities\\Purchase': { table: 'purchases', col: 'reference', includes: 'details', dateField: 'date' },
    'Purchase Request': { table: 'purchases', col: 'reference', includes: 'details', dateField: 'date' },
    'Over Budget': { table: 'purchases', col: 'reference', includes: 'details', dateField: 'date' },
    'Modules\\TargetSale\\Entities\\TargetSale': { table: 'target_sales', col: 'reference', includes: null, dateField: 'month' },
    'Target Sales': { table: 'target_sales', col: 'reference', includes: null, dateField: 'month' },
    'Modules\\Product\\Entities\\ProductRequest': { table: 'product_requests', col: 'product_name', includes: null, dateField: 'created_at' },
    'Product Request': { table: 'product_requests', col: 'product_name', includes: null, dateField: 'created_at' },
    'Modules\\Product\\Entities\\ProductChangeRequest': { table: 'product_change_requests', col: 'request_number', includes: null, dateField: 'created_at' },
    'Master Inventory': { table: 'product_change_requests', col: 'request_number', includes: null, dateField: 'created_at' },
    'Perubahan Master Data Inventory': { table: 'product_change_requests', col: 'request_number', includes: null, dateField: 'created_at' },
    'Product Change Request': { table: 'product_change_requests', col: 'request_number', includes: null, dateField: 'created_at' },
    'Modules\\MRP\\Entities\\MRP': { table: 'mrps', col: 'reference_code', includes: null, dateField: 'time_frame_start' },
    'Modules\\\\MRP\\\\Entities\\\\MRP': { table: 'mrps', col: 'reference_code', includes: null, dateField: 'time_frame_start' },
    'MRP': { table: 'mrps', col: 'reference_code', includes: null, dateField: 'time_frame_start' },
    'Modules\\Manufacturing\\Entities\\MPP': { table: 'planning_produksi', col: 'pro_code', includes: 'mpp', dateField: 'start_date' },
    'MPP': { table: 'planning_produksi', col: 'pro_code', includes: 'mpp', dateField: 'start_date' },
    'MPP (Jadwal Produksi)': { table: 'planning_produksi', col: 'pro_code', includes: 'mpp', dateField: 'start_date' },
    'Modules\\Manufacturing\\Entities\\MPPChangeRequest': { table: 'mpp_change_requests', col: 'request_number', includes: 'mpp_change', dateField: 'created_at' },
    'MPP Change Request': { table: 'mpp_change_requests', col: 'request_number', includes: 'mpp_change', dateField: 'created_at' }
};

function resolveSourceConfig(reqObj, typeRow) {
    // 1. Specialized overrides for change request models sharing the parent approval_type
    if (
        reqObj.requestable_type === 'Modules\\Manufacturing\\Entities\\MPPChangeRequest' ||
        reqObj.requestable_type === 'MPP Change Request'
    ) {
        return LEGACY_TABLE_MAP[reqObj.requestable_type];
    }
    if (LEGACY_TABLE_MAP[reqObj.requestable_type]) {
        return LEGACY_TABLE_MAP[reqObj.requestable_type];
    }
    // 2. Dynamic config from approval_types table
    if (typeRow && typeRow.target_table) {
        let includes = null;
        if (typeRow.target_table === 'planning_produksi') includes = 'mpp';
        else if (typeRow.target_table === 'master_budget' || typeRow.target_table === 'purchases') includes = 'details';
        return {
            table: typeRow.target_table,
            col: typeRow.ref_column || 'id',
            includes,
            dateField: typeRow.date_column || 'created_at',
            amountCol: typeRow.amount_column || null
        };
    }
    return null;
}

async function resolveSourceRefName(reqObj, typeRow) {
    const cfg = resolveSourceConfig(reqObj, typeRow);
    if (!cfg || !cfg.table) return '';
    try {
        const validId = await approvalService.isValidTableColumn(db, cfg.table, 'id');
        if (!validId) return '';
        const [src] = await db.execute(`SELECT * FROM \`${cfg.table}\` WHERE id = ? LIMIT 1`, [reqObj.requestable_id]);
        if (src.length === 0) return '';
        const r = src[0];
        return r[cfg.col] || r.reference || r.reference_code || r.no_budgeting || r.pro_code || r.request_number || r.code || r.name || r.id || '';
    } catch (err) {
        console.error('Err resolving refName:', err.message);
        return '';
    }
}

// --- CORE APPROVAL LOGIC ---

exports.getApprovalRequests = async (req, res) => {
    try {
        const { type, status = 'pending', user_id, month, year } = req.query;

        if (!user_id) return res.json({ data: [] });

        const [allTypes] = await db.execute('SELECT * FROM approval_types');
        const typeById = new Map(allTypes.map(t => [Number(t.id), t]));

        let query = `
            SELECT ar.*, t.approval_name, t.approval_code, t.target_table, t.ref_column,
                   t.amount_column, t.date_column, t.status_column, t.summary_columns,
                   u.name as creator_name
            FROM approval_requests ar
            LEFT JOIN approval_types t ON ar.approval_types_id = t.id
            LEFT JOIN users u ON ar.created_by = u.id
            JOIN approval_request_logs al ON ar.id = al.approval_request_id
            WHERE ar.status = ?
            AND al.user_id = ?
            AND al.action = "assigned"
            AND al.level = ar.current_level
        `;
        let params = [status.toLowerCase(), user_id];

        if (type && type !== 'all') {
            const typeLower = String(type).toLowerCase();
            if (typeLower === 'inv_change') {
                const invTypes = allTypes.filter(t =>
                    t.approval_code === 'INV_CHANGE' ||
                    t.approval_code === 'MDP' ||
                    t.approval_code === 'INV_NEW' ||
                    t.target_table === 'product_change_requests' ||
                    t.target_table === 'products'
                );
                const aliases = LEGACY_TYPE_ALIASES['inv_change'] || [];
                const invTypeIds = invTypes.map(t => t.id);
                const invModelClasses = invTypes.map(t => t.model_class || t.approval_name).filter(Boolean);
                const allAliases = Array.from(new Set([...aliases, ...invModelClasses, 'Master Data Product']));

                if (invTypeIds.length > 0 && allAliases.length > 0) {
                    query += ` AND (ar.approval_types_id IN (${invTypeIds.map(() => '?').join(',')}) OR ar.requestable_type IN (${allAliases.map(() => '?').join(',')}))`;
                    params.push(...invTypeIds, ...allAliases);
                } else if (invTypeIds.length > 0) {
                    query += ` AND ar.approval_types_id IN (${invTypeIds.map(() => '?').join(',')})`;
                    params.push(...invTypeIds);
                } else if (allAliases.length > 0) {
                    query += ` AND ar.requestable_type IN (${allAliases.map(() => '?').join(',')})`;
                    params.push(...allAliases);
                }
            } else {
                // Match either legacy tab alias or dynamic approval_types row (by id, code, or name)
                const matchedType = allTypes.find(t =>
                    String(t.id) === String(type) ||
                    (t.approval_code && t.approval_code.toLowerCase() === typeLower) ||
                    (t.approval_name && t.approval_name.toLowerCase() === typeLower) ||
                    (typeLower === 'budget' && t.approval_code === 'Budget') ||
                    (typeLower === 'purchase' && t.approval_code === 'PR') ||
                    (typeLower === 'target' && t.approval_code === 'Sales') ||
                    (typeLower === 'product' && t.approval_code === 'Product') ||
                    (typeLower === 'mpp' && (t.approval_code === 'MPP' || t.target_table === 'planning_produksi'))
                );

                const aliases = LEGACY_TYPE_ALIASES[typeLower] || LEGACY_TYPE_ALIASES[type] || [];

                if (matchedType && aliases.length > 0) {
                    query += ` AND (ar.approval_types_id = ? OR ar.requestable_type IN (${aliases.map(() => '?').join(',')}))`;
                    params.push(matchedType.id, ...aliases);
                } else if (matchedType) {
                    query += ' AND (ar.approval_types_id = ? OR ar.requestable_type = ?)';
                    params.push(matchedType.id, matchedType.model_class || matchedType.approval_name);
                } else if (aliases.length > 0) {
                    query += ` AND ar.requestable_type IN (${aliases.map(() => '?').join(',')})`;
                    params.push(...aliases);
                } else {
                    query += ' AND ar.requestable_type = ?';
                    params.push(type);
                }
            }
        }

        query += ' ORDER BY ar.created_at DESC';
        const [requests] = await db.execute(query, params);

        const resultRequests = [];

        for (let reqObj of requests) {
            const typeRow = typeById.get(Number(reqObj.approval_types_id)) || null;
            const config = resolveSourceConfig(reqObj, typeRow);

            reqObj.type_metadata = typeRow ? {
                id: typeRow.id,
                approval_code: typeRow.approval_code,
                approval_name: typeRow.approval_name,
                target_table: config?.table || typeRow.target_table,
                ref_column: config?.col || typeRow.ref_column,
                amount_column: typeRow.amount_column,
                date_column: typeRow.date_column,
                status_column: typeRow.status_column,
                summary_columns: typeRow.summary_columns
            } : null;

            if (config && config.table) {
                const validTable = await approvalService.isValidTableColumn(db, config.table, 'id');
                if (validTable) {
                    const [source] = await db.execute(`SELECT * FROM \`${config.table}\` WHERE id = ?`, [reqObj.requestable_id]);
                    if (source.length > 0) {
                        const requestable = source[0];

                        // Month/Year Filtering (only when explicitly passed in query)
                        if ((month || year) && config.dateField && requestable[config.dateField] !== undefined) {
                            let match = true;
                            if (month) {
                                const val = requestable[config.dateField];
                                const sourceMonth = (typeof val === 'number' || /^\d{1,2}$/.test(String(val)))
                                    ? parseInt(val)
                                    : (val ? new Date(val).getMonth() + 1 : null);
                                if (sourceMonth !== null && sourceMonth !== parseInt(month)) match = false;
                            }
                            if (year && match) {
                                const val = requestable[config.dateField];
                                const sourceYear = config.table === 'master_budget'
                                    ? new Date(requestable.periode_awal).getFullYear()
                                    : (requestable.year ? parseInt(requestable.year) : (val ? new Date(val).getFullYear() : null));
                                if (sourceYear !== null && sourceYear !== parseInt(year)) match = false;
                            }
                            if (!match) continue;
                        }

                        reqObj.requestable = requestable;

                        if (config.table === 'product_change_requests' || config.table === 'mpp_change_requests') {
                            try {
                                reqObj.requestable.old_data_parsed = typeof requestable.old_data === 'string' ? JSON.parse(requestable.old_data) : (requestable.old_data || {});
                            } catch (e) {
                                reqObj.requestable.old_data_parsed = {};
                            }
                            try {
                                reqObj.requestable.change_data_parsed = typeof requestable.change_data === 'string' ? JSON.parse(requestable.change_data) : (requestable.change_data || {});
                            } catch (e) {
                                reqObj.requestable.change_data_parsed = {};
                            }
                        }

                        if (config.table === 'products') {
                            if (requestable.category_id) {
                                const [cats] = await db.execute('SELECT category_name FROM categories WHERE id = ? LIMIT 1', [requestable.category_id]);
                                if (cats.length > 0) reqObj.requestable.category_name = cats[0].category_name;
                            }
                            if (requestable.supplier_id) {
                                const [sups] = await db.execute('SELECT supplier_name, supplier_code FROM suppliers WHERE id = ? LIMIT 1', [requestable.supplier_id]);
                                if (sups.length > 0) {
                                    reqObj.requestable.supplier_name = sups[0].supplier_name;
                                    reqObj.requestable.supplier_code = sups[0].supplier_code;
                                }
                            }
                            const [units] = await db.execute(
                                'SELECT level, unit_code, conversion_qty, buy_price, sell_price FROM product_units WHERE product_id = ? ORDER BY level ASC',
                                [reqObj.requestable_id]
                            );
                            reqObj.requestable.units = units;
                            if (units.length > 0) {
                                reqObj.requestable.buy_price_l1 = Number(units[0].buy_price || requestable.purchase_price || requestable.product_price || 0);
                                reqObj.requestable.sell_price_l1 = Number(units[0].sell_price || 0);
                            } else {
                                reqObj.requestable.buy_price_l1 = Number(requestable.purchase_price || requestable.product_price || 0);
                                reqObj.requestable.sell_price_l1 = 0;
                            }

                            const [locs] = await db.execute(
                                `SELECT pl.warehouse_id, pl.aisle, pl.stock, pl.min_qty, pl.max_qty, w.name as warehouse_name, w.code as warehouse_code
                                 FROM product_locations pl
                                 LEFT JOIN warehouses w ON pl.warehouse_id = w.id
                                 WHERE pl.product_id = ?`,
                                [reqObj.requestable_id]
                            );
                            reqObj.requestable.warehouses = locs;

                            const [prodSups] = await db.execute(
                                `SELECT ps.*, s.supplier_name, s.supplier_code
                                 FROM product_suppliers ps
                                 LEFT JOIN suppliers s ON ps.supplier_id = s.id
                                 WHERE ps.product_id = ?
                                 ORDER BY ps.is_primary DESC, ps.id ASC`,
                                [reqObj.requestable_id]
                            );
                            reqObj.requestable.product_suppliers = prodSups;
                            reqObj.requestable.is_multi_supplier = prodSups.length > 1;
                            if (!reqObj.requestable.supplier_name && prodSups.length > 0) {
                                reqObj.requestable.supplier_name = prodSups[0].supplier_name;
                            }
                        }

                        if (config.table === 'planning_produksi') {
                            const [proDet] = await db.execute(
                                `SELECT p.product_name, p.product_code, m.name as mold_name, m.code as mold_code, mach.name as machine_name
                                 FROM planning_produksi pro
                                 LEFT JOIN products p ON pro.product_id = p.id
                                 LEFT JOIN molds m ON pro.mold_id = m.id
                                 LEFT JOIN machines mach ON (pro.machine_id = mach.code OR pro.machine_id = CAST(mach.id AS CHAR))
                                 WHERE pro.id = ? LIMIT 1`,
                                [reqObj.requestable_id]
                            );
                            if (proDet.length > 0) {
                                Object.assign(reqObj.requestable, proDet[0]);
                            }
                        } else if (config.table === 'mpp_change_requests' && requestable.pro_id) {
                            const [proDet] = await db.execute(
                                `SELECT pro.pro_code, pro.machine_id, pro.mold_id, pro.shift, pro.target_qty,
                                        p.product_name, p.product_code, m.name as mold_name, m.code as mold_code
                                 FROM planning_produksi pro
                                 LEFT JOIN products p ON pro.product_id = p.id
                                 LEFT JOIN molds m ON pro.mold_id = m.id
                                 WHERE pro.id = ? LIMIT 1`,
                                [requestable.pro_id]
                            );
                            if (proDet.length > 0) {
                                reqObj.requestable.pro_info = proDet[0];
                            }
                        }

                        if (config.includes === 'details') {
                            if (config.table === 'master_budget') {
                                const [details] = await db.execute(
                                    'SELECT bd.*, c.category_name FROM budget_details bd LEFT JOIN categories c ON bd.category_id = c.id WHERE bd.master_budget_id = ?',
                                    [reqObj.requestable_id]
                                );
                                reqObj.requestable.details = details;
                            } else if (config.table === 'purchases') {
                                const [details] = await db.execute(
                                    `SELECT pd.*, p.product_name, p.product_code, p.product_unit, p.is_asset as p_is_asset, p.is_mandatory as p_is_mandatory,
                                            c.id as cat_id, c.category_name
                                     FROM purchase_details pd
                                     LEFT JOIN products p ON pd.product_id = p.id
                                     LEFT JOIN categories c ON p.category_id = c.id
                                     WHERE pd.purchase_id = ?`,
                                    [reqObj.requestable_id]
                                );
                                reqObj.requestable.purchase_details = details.map(d => ({
                                    ...d,
                                    product_name: d.product_name,
                                    product_unit: d.product_unit || 'Unit',
                                    is_asset: !!d.is_asset,
                                    product: {
                                        is_mandatory: !!d.p_is_mandatory,
                                        is_asset: !!d.p_is_asset,
                                        category: { id: d.cat_id, category_name: d.category_name }
                                    }
                                }));

                                if (requestable.master_budget_id) {
                                    const [mb] = await db.execute(
                                        `SELECT mb.*, COALESCE(d.department_name, 'Direksi') as dept_name
                                         FROM master_budget mb
                                         LEFT JOIN departments d ON mb.department_id = d.id
                                         WHERE mb.id = ?`,
                                        [requestable.master_budget_id]
                                    );
                                    if (mb.length > 0) {
                                        reqObj.requestable.master_budget = {
                                            ...mb[0],
                                            department: { department_name: mb[0].dept_name }
                                        };
                                    }
                                }

                                const [allocs] = await db.execute(
                                    `SELECT pba.*,
                                            mb.no_budgeting as master_reference,
                                            COALESCE(d.department_name, 'Direksi') as src_department_name,
                                            bd.category_name as source_category_name
                                     FROM purchase_budget_allocations pba
                                     LEFT JOIN master_budget mb ON pba.source_master_budget_id = mb.id
                                     LEFT JOIN departments d ON mb.department_id = d.id
                                     LEFT JOIN budget_details bd ON pba.source_budget_detail_id = bd.id
                                     WHERE pba.purchase_id = ?`,
                                    [reqObj.requestable_id]
                                );
                                reqObj.requestable.purchase_budget_allocations = allocs;
                            }
                        }

                        if (reqObj.requestable.department_id !== undefined && reqObj.requestable.department_id !== null) {
                            const [dept] = await db.execute('SELECT department_name FROM departments WHERE id = ?', [reqObj.requestable.department_id]);
                            if (dept.length > 0) reqObj.requestable.department = dept[0];
                        }
                    }
                }
            }

            // Load Logs
            const [logs] = await db.execute(`
                SELECT al.*, u.name as user_name 
                FROM approval_request_logs al 
                LEFT JOIN users u ON al.user_id = u.id 
                WHERE al.approval_request_id = ?
                ORDER BY al.id ASC
            `, [reqObj.id]);
            reqObj.logs = logs.map(l => ({
                ...l,
                user: { name: l.user_name }
            }));

            reqObj.creator = { name: reqObj.creator_name || 'System' };
            resultRequests.push(reqObj);
        }

        return res.json({ data: serialize(resultRequests) });
    } catch (error) { 
        console.error(error);
        res.status(500).json({ message: error.message }); 
    }
};

exports.approveRequest = async (req, res) => {
    try {
        const { id } = req.params;
        const { user_id, comment } = req.body;
        await approvalService.process(id, user_id, 'approved', comment);
        return res.json({ message: 'Request approved successfully' });
    } catch (error) { res.status(400).json({ message: error.message }); }
};

exports.rejectRequest = async (req, res) => {
    try {
        const { id } = req.params;
        const { user_id, comment } = req.body;
        await approvalService.process(id, user_id, 'rejected', comment);
        return res.json({ message: 'Request rejected successfully' });
    } catch (error) { res.status(400).json({ message: error.message }); }
};

exports.getPendingCounts = async (req, res) => {
    try {
        const userId = req.user?.id || req.query.user_id;
        
        if (!userId || userId == 9 || req.user?.email === 'admin@epu.com') {
            return res.json({
                'Master Budget': 0,
                'Target Sales': 0,
                'Product Request': 0,
                'Master Inventory': 0,
                'Perubahan Master Data Inventory': 0,
                'inv_change': 0,
                'Over Budget': 0,
                'MPP': 0,
                'Total': 0,
                by_type: {}
            });
        }

        const query = `
            SELECT t.id as type_id, t.approval_code, t.approval_name, t.target_table, COUNT(*) as count
            FROM approval_request_logs al
            JOIN approval_requests ar ON al.approval_request_id = ar.id
            JOIN approval_types t ON ar.approval_types_id = t.id
            WHERE al.user_id = ?
            AND al.action = "assigned"
            AND al.level = ar.current_level
            AND ar.status = "pending"
            AND (t.approval_code != 'PR' OR t.approval_code IS NULL)
            AND (ar.requestable_type NOT LIKE '%Purchase%' OR ar.requestable_type IS NULL)
            GROUP BY t.id, t.approval_code, t.approval_name, t.target_table
        `;

        const [rows] = await db.execute(query, [userId]);

        const counts = {
            'Master Budget': 0,
            'Target Sales': 0,
            'Product Request': 0,
            'Master Inventory': 0,
            'Perubahan Master Data Inventory': 0,
            'inv_change': 0,
            'Over Budget': 0,
            'MPP': 0,
            'Total': 0,
            by_type: {}
        };

        rows.forEach(row => {
            const code = row.approval_code;
            const name = row.approval_name;
            const countVal = parseInt(row.count);

            if (row.type_id) {
                counts.by_type[String(row.type_id)] = countVal;
            }
            if (code) {
                counts[code] = (counts[code] || 0) + countVal;
                counts[code.toLowerCase()] = (counts[code.toLowerCase()] || 0) + countVal;
            }
            if (name) {
                counts[name] = (counts[name] || 0) + countVal;
            }

            if (code === 'Budget') {
                counts['Master Budget'] += countVal;
            } else if (code === 'Sales') {
                counts['Target Sales'] += countVal;
            } else if (code === 'Product') {
                counts['Product Request'] += countVal;
            } else if (
                code === 'INV_CHANGE' ||
                code === 'MDP' ||
                code === 'INV_NEW' ||
                row.target_table === 'products' ||
                row.target_table === 'product_change_requests'
            ) {
                counts['Master Inventory'] += countVal;
                counts['Perubahan Master Data Inventory'] += countVal;
                counts['inv_change'] += countVal;
            } else if (code === 'OB') {
                counts['Over Budget'] += countVal;
            } else if (code === 'MPP') {
                counts['MPP'] += countVal;
            }

            if (code !== 'PR') {
                counts['Total'] += countVal;
            }
        });

        return res.json(counts);
    } catch (error) {
        console.error(error);
        res.status(500).json({ message: error.message });
    }
};

exports.getNotifications = async (req, res) => {
    try {
        const userId = req.user?.id || req.user?.userId || req.query.user_id;
        if (!userId || userId == 9 || req.user?.email === 'admin@epu.com') {
            return res.json({ notifications: [], counts: { total: 0, persetujuan: 0, pengajuan: 0 }, approval_types: [] });
        }
        const notifications = [];

        const [allTypes] = await db.execute(`SELECT * FROM approval_types`);
        const typeById = new Map(allTypes.map(t => [Number(t.id), t]));
        const schemaMap = await approvalService.getSchemaMap(db);

        // 1. PERSETUJUAN: Pending approval requests assigned to current user
        const persetujuanQuery = `
            SELECT ar.*, t.approval_name, t.approval_code, u.name as creator_name,
                   al.created_at as assigned_at, al.level as assigned_level
            FROM approval_request_logs al
            JOIN approval_requests ar ON al.approval_request_id = ar.id
            LEFT JOIN approval_types t ON ar.approval_types_id = t.id
            LEFT JOIN users u ON ar.created_by = u.id
            WHERE al.user_id = ?
            AND al.action = "assigned"
            AND al.level = ar.current_level
            AND ar.status = "pending"
            AND (t.approval_code != 'PR' OR t.approval_code IS NULL)
            AND (ar.requestable_type NOT LIKE '%Purchase%' OR ar.requestable_type IS NULL)
            ORDER BY al.created_at DESC
        `;
        const [persetujuanRows] = await db.execute(persetujuanQuery, [userId]);

        // 2. PENGAJUAN: Approval requests created by current user
        const pengajuanQuery = `
            SELECT ar.*, t.approval_name, t.approval_code
            FROM approval_requests ar
            LEFT JOIN approval_types t ON ar.approval_types_id = t.id
            WHERE ar.created_by = ?
            AND (t.approval_code != 'PR' OR t.approval_code IS NULL)
            AND (ar.requestable_type NOT LIKE '%Purchase%' OR ar.requestable_type IS NULL)
            ORDER BY ar.updated_at DESC
            LIMIT 30
        `;
        const [pengajuanRows] = await db.execute(pengajuanQuery, [userId]);

        // Batch resolve source document reference names (avoids N+1 per-row queries)
        const tableBuckets = new Map();
        const candidateCols = ['reference', 'reference_code', 'no_budgeting', 'pro_code', 'request_number', 'code', 'name'];
        for (const row of [...persetujuanRows, ...pengajuanRows]) {
            const typeRow = typeById.get(Number(row.approval_types_id)) || null;
            const cfg = resolveSourceConfig(row, typeRow);
            if (!cfg || !cfg.table || !row.requestable_id) continue;
            const tableCols = schemaMap[cfg.table];
            if (!tableCols || !tableCols.some(c => c.name === 'id')) continue;
            let bucket = tableBuckets.get(cfg.table);
            if (!bucket) {
                bucket = { ids: new Set(), cols: new Set(['id']) };
                tableBuckets.set(cfg.table, bucket);
            }
            bucket.ids.add(Number(row.requestable_id));
            if (cfg.col && tableCols.some(c => c.name === cfg.col)) {
                bucket.cols.add(cfg.col);
            }
            for (const cName of candidateCols) {
                if (tableCols.some(c => c.name === cName)) bucket.cols.add(cName);
            }
        }

        const refLookup = new Map();
        await Promise.all(
            Array.from(tableBuckets.entries()).map(async ([tableName, bucket]) => {
                const ids = Array.from(bucket.ids).filter(Boolean);
                if (ids.length === 0) return;
                const selectCols = Array.from(bucket.cols).map(c => `\`${c}\``).join(', ');
                const placeholders = ids.map(() => '?').join(', ');
                try {
                    const [srcRows] = await db.execute(
                        `SELECT ${selectCols} FROM \`${tableName}\` WHERE id IN (${placeholders})`,
                        ids
                    );
                    for (const srcRow of srcRows) {
                        refLookup.set(`${tableName}:${srcRow.id}`, srcRow);
                    }
                } catch (err) {
                    console.error(`Err batch resolving refNames for ${tableName}:`, err.message);
                }
            })
        );

        const getRefName = (row) => {
            const typeRow = typeById.get(Number(row.approval_types_id)) || null;
            const cfg = resolveSourceConfig(row, typeRow);
            if (!cfg || !cfg.table) return '';
            const r = refLookup.get(`${cfg.table}:${row.requestable_id}`);
            if (!r) return '';
            return r[cfg.col] || r.reference || r.reference_code || r.no_budgeting || r.pro_code || r.request_number || r.code || r.name || r.id || '';
        };

        // Batch fetch approval_request_logs for all pengajuanRows (avoids N+1 per-row queries)
        const pengajuanIds = pengajuanRows.map(r => Number(r.id)).filter(Boolean);
        const assignedLogMap = new Map();
        const approvedLogMap = new Map();
        const rejectedLogMap = new Map();
        if (pengajuanIds.length > 0) {
            const placeholders = pengajuanIds.map(() => '?').join(', ');
            const [allLogs] = await db.execute(`
                SELECT al.approval_request_id, al.level, al.action, al.id, u.name as approver_name
                FROM approval_request_logs al
                LEFT JOIN users u ON al.user_id = u.id
                WHERE al.approval_request_id IN (${placeholders})
                AND al.action IN ('assigned', 'approved', 'rejected')
                ORDER BY al.id DESC
            `, pengajuanIds);
            for (const log of allLogs) {
                const reqId = Number(log.approval_request_id);
                if (log.action === 'assigned') {
                    const key = `${reqId}:${log.level}`;
                    if (!assignedLogMap.has(key)) assignedLogMap.set(key, log);
                } else if (log.action === 'approved') {
                    if (!approvedLogMap.has(reqId)) approvedLogMap.set(reqId, log);
                } else if (log.action === 'rejected') {
                    if (!rejectedLogMap.has(reqId)) rejectedLogMap.set(reqId, log);
                }
            }
        }

        for (const row of persetujuanRows) {
            const refName = getRefName(row);
            const typeLabel = row.approval_name || 'Dokumen';
            const detailStr = refName ? `${typeLabel} (${refName})` : typeLabel;
            const emergencyPrefix = row.request_mode === 'post_approval' ? '[DARURAT] ' : '';

            notifications.push({
                id: `persetujuan_${row.id}`,
                request_id: row.id,
                category: 'persetujuan',
                title: `${emergencyPrefix}1 Data ${detailStr} menunggu ${row.request_mode === 'post_approval' ? 'pengesahan' : 'approval'} anda`,
                status: 'pending',
                request_mode: row.request_mode || 'pre_approval',
                icon: 'clock',
                created_at: row.assigned_at || row.updated_at || row.created_at,
                approval_name: row.approval_name,
                approval_code: row.approval_code,
                approval_types_id: row.approval_types_id,
                creator_name: row.creator_name || 'System'
            });
        }

        for (const row of pengajuanRows) {
            const refName = getRefName(row);
            const typeLabel = row.approval_name || 'Dokumen';
            const detailStr = refName ? `${typeLabel}: ${refName}` : typeLabel;

            if (row.status === 'pending') {
                const approverLog = assignedLogMap.get(`${Number(row.id)}:${row.current_level}`);
                const approverName = approverLog?.approver_name || 'Approver';
                notifications.push({
                    id: `pengajuan_${row.id}`,
                    request_id: row.id,
                    category: 'pengajuan',
                    title: `${row.request_mode === 'post_approval' ? '[DARURAT] ' : ''}1 Data ${typeLabel} yang anda ajukan belum di approve oleh ${approverName} (level ${row.current_level})`,
                    status: 'pending',
                    request_mode: row.request_mode || 'pre_approval',
                    icon: 'clock',
                    created_at: row.updated_at || row.created_at,
                    approval_name: row.approval_name,
                    approval_code: row.approval_code,
                    approval_types_id: row.approval_types_id
                });
            } else if (row.status === 'approved') {
                const apprLog = approvedLogMap.get(Number(row.id));
                const approverName = apprLog?.approver_name || 'System';
                const levelNum = apprLog ? apprLog.level : row.current_level;

                notifications.push({
                    id: `pengajuan_${row.id}`,
                    request_id: row.id,
                    category: 'pengajuan',
                    title: `${approverName} (Level ${levelNum}) Mengapprove ${detailStr}`,
                    status: 'approved',
                    request_mode: row.request_mode || 'pre_approval',
                    icon: 'check',
                    created_at: row.updated_at || row.created_at,
                    approval_name: row.approval_name,
                    approval_code: row.approval_code,
                    approval_types_id: row.approval_types_id
                });
            } else if (row.status === 'rejected') {
                const rejLog = rejectedLogMap.get(Number(row.id));
                const approverName = rejLog?.approver_name || 'System';
                const levelNum = rejLog ? rejLog.level : row.current_level;

                notifications.push({
                    id: `pengajuan_${row.id}`,
                    request_id: row.id,
                    category: 'pengajuan',
                    title: `${approverName} (Level ${levelNum}) Menolak ${detailStr}`,
                    status: 'rejected',
                    request_mode: row.request_mode || 'pre_approval',
                    icon: 'x',
                    created_at: row.updated_at || row.created_at,
                    approval_name: row.approval_name,
                    approval_code: row.approval_code,
                    approval_types_id: row.approval_types_id
                });
            }
        }

        notifications.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());

        const counts = {
            total: notifications.length,
            persetujuan: notifications.filter(n => n.category === 'persetujuan').length,
            pengajuan: notifications.filter(n => n.category === 'pengajuan').length
        };

        const activeApprovalTypes = Array.from(new Set(
            notifications.map(n => n.approval_name).filter(Boolean)
        ));

        return res.json({ notifications: serialize(notifications), counts, approval_types: activeApprovalTypes });

    } catch (error) {
        console.error('getNotifications error:', error);
        res.status(500).json({ message: error.message });
    }
};




// ─── Approval Rules CRUD ───────────────────────────────────────────────────

exports.createApprovalRule = async (req, res) => {
    const connection = await db.getConnection();
    try {
        await connection.beginTransaction();
        const { approval_types_id, rule_name, name, is_active, levels } = req.body;
        const actualRuleName = rule_name || name || 'Approval Rule';

        const [result] = await connection.execute(
            'INSERT INTO approval_rules (approval_types_id, rule_name, is_active, created_at, updated_at) VALUES (?, ?, ?, NOW(), NOW())',
            [approval_types_id, actualRuleName, is_active ? 1 : 0]
        );
        const ruleId = result.insertId;

        if (levels && levels.length > 0) {
            for (const level of levels) {
                const [lvlResult] = await connection.execute(
                    'INSERT INTO approval_rule_levels (approval_rules_id, level, amount_limit, is_active, created_at, updated_at) VALUES (?, ?, ?, 1, NOW(), NOW())',
                    [ruleId, level.level, level.amount_limit || 0]
                );
                const levelId = lvlResult.insertId;

                // Support both level.pairs (from frontend modal) and level.users
                if (level.pairs && Array.isArray(level.pairs)) {
                    for (let pairIdx = 0; pairIdx < level.pairs.length; pairIdx++) {
                        const pair = level.pairs[pairIdx];
                        if (pair.requester && Array.isArray(pair.requester)) {
                            for (const uid of pair.requester) {
                                await connection.execute(
                                    'INSERT INTO approval_rule_users (approval_rule_levels_id, user_id, role, sequence, is_active, created_at, updated_at) VALUES (?, ?, "requester", ?, 1, NOW(), NOW())',
                                    [levelId, uid, pairIdx]
                                );
                            }
                        }
                        if (pair.approver && Array.isArray(pair.approver)) {
                            for (const uid of pair.approver) {
                                await connection.execute(
                                    'INSERT INTO approval_rule_users (approval_rule_levels_id, user_id, role, sequence, is_active, created_at, updated_at) VALUES (?, ?, "approver", ?, 1, NOW(), NOW())',
                                    [levelId, uid, pairIdx]
                                );
                            }
                        }
                    }
                } else if (level.users && Array.isArray(level.users)) {
                    for (const user of level.users) {
                        await connection.execute(
                            'INSERT INTO approval_rule_users (approval_rule_levels_id, user_id, role, sequence, is_active, created_at, updated_at) VALUES (?, ?, ?, ?, 1, NOW(), NOW())',
                            [levelId, user.user_id, user.role, user.sequence || 0]
                        );
                    }
                }
            }
        }

        await connection.commit();
        return res.status(201).json({ message: 'Approval rule created', id: ruleId });
    } catch (error) {
        await connection.rollback();
        res.status(500).json({ message: error.message });
    } finally { connection.release(); }
};

exports.updateApprovalRule = async (req, res) => {
    const connection = await db.getConnection();
    try {
        await connection.beginTransaction();
        const { id } = req.params;
        const { approval_types_id, rule_name, name, is_active, levels } = req.body;
        const actualRuleName = rule_name || name || 'Approval Rule';

        await connection.execute(
            'UPDATE approval_rules SET approval_types_id = ?, rule_name = ?, is_active = ?, updated_at = NOW() WHERE id = ?',
            [approval_types_id, actualRuleName, is_active ? 1 : 0, id]
        );

        // Delete existing levels and users, then re-insert
        const [existingLevels] = await connection.execute('SELECT id FROM approval_rule_levels WHERE approval_rules_id = ?', [id]);
        for (const lvl of existingLevels) {
            await connection.execute('DELETE FROM approval_rule_users WHERE approval_rule_levels_id = ?', [lvl.id]);
        }
        await connection.execute('DELETE FROM approval_rule_levels WHERE approval_rules_id = ?', [id]);

        if (levels && levels.length > 0) {
            for (const level of levels) {
                const [lvlResult] = await connection.execute(
                    'INSERT INTO approval_rule_levels (approval_rules_id, level, amount_limit, is_active, created_at, updated_at) VALUES (?, ?, ?, 1, NOW(), NOW())',
                    [id, level.level, level.amount_limit || 0]
                );
                const levelId = lvlResult.insertId;

                if (level.pairs && Array.isArray(level.pairs)) {
                    for (let pairIdx = 0; pairIdx < level.pairs.length; pairIdx++) {
                        const pair = level.pairs[pairIdx];
                        if (pair.requester && Array.isArray(pair.requester)) {
                            for (const uid of pair.requester) {
                                await connection.execute(
                                    'INSERT INTO approval_rule_users (approval_rule_levels_id, user_id, role, sequence, is_active, created_at, updated_at) VALUES (?, ?, "requester", ?, 1, NOW(), NOW())',
                                    [levelId, uid, pairIdx]
                                );
                            }
                        }
                        if (pair.approver && Array.isArray(pair.approver)) {
                            for (const uid of pair.approver) {
                                await connection.execute(
                                    'INSERT INTO approval_rule_users (approval_rule_levels_id, user_id, role, sequence, is_active, created_at, updated_at) VALUES (?, ?, "approver", ?, 1, NOW(), NOW())',
                                    [levelId, uid, pairIdx]
                                );
                            }
                        }
                    }
                } else if (level.users && Array.isArray(level.users)) {
                    for (const user of level.users) {
                        await connection.execute(
                            'INSERT INTO approval_rule_users (approval_rule_levels_id, user_id, role, sequence, is_active, created_at, updated_at) VALUES (?, ?, ?, ?, 1, NOW(), NOW())',
                            [levelId, user.user_id, user.role, user.sequence || 0]
                        );
                    }
                }
            }
        }

        await connection.commit();
        return res.json({ message: 'Approval rule updated' });
    } catch (error) {
        await connection.rollback();
        res.status(500).json({ message: error.message });
    } finally { connection.release(); }
};

exports.deleteApprovalRule = async (req, res) => {
    const connection = await db.getConnection();
    try {
        await connection.beginTransaction();
        const { id } = req.params;

        const [existingLevels] = await connection.execute('SELECT id FROM approval_rule_levels WHERE approval_rules_id = ?', [id]);
        for (const lvl of existingLevels) {
            await connection.execute('DELETE FROM approval_rule_users WHERE approval_rule_levels_id = ?', [lvl.id]);
        }
        await connection.execute('DELETE FROM approval_rule_levels WHERE approval_rules_id = ?', [id]);
        await connection.execute('DELETE FROM approval_rules WHERE id = ?', [id]);

        await connection.commit();
        return res.json({ message: 'Approval rule deleted' });
    } catch (error) {
        await connection.rollback();
        res.status(500).json({ message: error.message });
    } finally { connection.release(); }
};
