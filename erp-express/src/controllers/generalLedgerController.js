const db = require('../config/db');
const accountingService = require('../services/accountingService');

const serialize = (data) => JSON.parse(JSON.stringify(data, (k, v) => (typeof v === 'bigint' ? v.toString() : v)));

// ═══════════════════════════════════════════════════════════════════════════
// 1. AKUN GL (Extended Chart of Accounts)
// ═══════════════════════════════════════════════════════════════════════════
exports.getAccounts = async (req, res) => {
    try {
        const { search, type, active_only, is_header } = req.query;
        let q = `
            SELECT c.*, cat.name AS category_name, p.code AS parent_code, p.name AS parent_name,
                   COALESCE((SELECT SUM(jl.debit - jl.credit) FROM journal_entry_lines jl JOIN journal_entries je ON jl.journal_id = je.id WHERE jl.account_id = c.id AND je.status = 'Posted'), 0) AS raw_net
            FROM chart_of_accounts c
            LEFT JOIN gl_categories cat ON c.category_id = cat.id
            LEFT JOIN chart_of_accounts p ON c.parent_id = p.id
            WHERE 1=1
        `;
        const params = [];
        if (search) {
            q += ` AND (c.code LIKE ? OR c.name LIKE ?)`;
            params.push(`%${search}%`, `%${search}%`);
        }
        if (type && type !== 'all') {
            q += ` AND c.type = ?`;
            params.push(type);
        }
        if (active_only === 'true' || active_only === '1') {
            q += ` AND c.is_active = 1`;
        }
        if (is_header !== undefined && is_header !== '') {
            q += ` AND c.is_header = ?`;
            params.push(Number(is_header));
        }
        q += ` ORDER BY c.code ASC`;
        const [rows] = await db.query(q, params);
        const enriched = rows.map(r => {
            const net = r.normal_balance === 'Credit'
                ? accountingService.toNum(r.opening_balance) - accountingService.toNum(r.raw_net)
                : accountingService.toNum(r.opening_balance) + accountingService.toNum(r.raw_net);
            return { ...r, current_balance: accountingService.round2(net) };
        });
        res.json({ success: true, data: serialize(enriched) });
    } catch (e) { res.status(500).json({ message: e.message }); }
};

exports.createAccount = async (req, res) => {
    try {
        const { code, name, type, is_active, level, parent_id, category_id, normal_balance, report_group, is_header, opening_balance, description } = req.body;
        const autoNormal = normal_balance || (['Liability', 'Equity', 'Revenue'].includes(type) ? 'Credit' : 'Debit');
        const autoGroup = report_group || ({
            Asset: 'ASSET', Liability: 'LIABILITY', Equity: 'EQUITY', Revenue: 'REVENUE', COGS: 'COGS', Expense: 'EXPENSE'
        }[type] || 'EXPENSE');

        const [ins] = await db.query(
            `INSERT INTO chart_of_accounts (code, name, type, is_active, level, parent_id, category_id, normal_balance, report_group, is_header, opening_balance, description, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW(), NOW())`,
            [code, name, type || 'Expense', is_active ?? 1, level || 4, parent_id || null, category_id || null, autoNormal, autoGroup, is_header ? 1 : 0, opening_balance || 0, description || null]
        );
        res.status(201).json({ success: true, id: ins.insertId, message: 'Akun GL berhasil dibuat' });
    } catch (e) { res.status(500).json({ message: e.message }); }
};

exports.updateAccount = async (req, res) => {
    try {
        const { id } = req.params;
        const { code, name, type, is_active, level, parent_id, category_id, normal_balance, report_group, is_header, opening_balance, description } = req.body;
        const autoNormal = normal_balance || (['Liability', 'Equity', 'Revenue'].includes(type) ? 'Credit' : 'Debit');
        const autoGroup = report_group || ({
            Asset: 'ASSET', Liability: 'LIABILITY', Equity: 'EQUITY', Revenue: 'REVENUE', COGS: 'COGS', Expense: 'EXPENSE'
        }[type] || 'EXPENSE');

        await db.query(
            `UPDATE chart_of_accounts
             SET code=?, name=?, type=?, is_active=?, level=?, parent_id=?, category_id=?, normal_balance=?, report_group=?, is_header=?, opening_balance=?, description=?, updated_at=NOW()
             WHERE id=?`,
            [code, name, type, is_active ?? 1, level || 4, parent_id || null, category_id || null, autoNormal, autoGroup, is_header ? 1 : 0, opening_balance || 0, description || null, id]
        );
        await accountingService.syncBankBalancesByCoaIds(db, [id]);
        res.json({ success: true, message: 'Akun GL berhasil diperbarui' });
    } catch (e) { res.status(500).json({ message: e.message }); }
};

exports.deleteAccount = async (req, res) => {
    try {
        const { id } = req.params;
        const [used] = await db.query(`SELECT COUNT(*) AS cnt FROM journal_entry_lines WHERE account_id = ?`, [id]);
        if (used[0].cnt > 0) {
            return res.status(400).json({ message: 'Akun GL sudah digunakan di transaksi jurnal dan tidak dapat dihapus. Nonaktifkan saja statusnya.' });
        }
        await db.query(`DELETE FROM chart_of_accounts WHERE id = ?`, [id]);
        res.json({ success: true, message: 'Akun GL berhasil dihapus' });
    } catch (e) { res.status(500).json({ message: e.message }); }
};

// ═══════════════════════════════════════════════════════════════════════════
// 2. GL KATEGORI
// ═══════════════════════════════════════════════════════════════════════════
exports.getCategories = async (req, res) => {
    try {
        const { search } = req.query;
        let q = `SELECT c.*, (SELECT COUNT(*) FROM chart_of_accounts a WHERE a.category_id = c.id) AS account_count FROM gl_categories c WHERE 1=1`;
        const params = [];
        if (search) { q += ` AND (c.code LIKE ? OR c.name LIKE ?)`; params.push(`%${search}%`, `%${search}%`); }
        q += ` ORDER BY c.code ASC`;
        const [rows] = await db.query(q, params);
        res.json({ success: true, data: serialize(rows) });
    } catch (e) { res.status(500).json({ message: e.message }); }
};

exports.createCategory = async (req, res) => {
    try {
        const { code, name, account_type, report_group, description } = req.body;
        const [ins] = await db.query(
            `INSERT INTO gl_categories (code, name, account_type, report_group, description) VALUES (?, ?, ?, ?, ?)`,
            [code, name, account_type || 'Expense', report_group || 'EXPENSE', description || null]
        );
        res.status(201).json({ success: true, id: ins.insertId });
    } catch (e) { res.status(500).json({ message: e.message }); }
};

exports.updateCategory = async (req, res) => {
    try {
        const { code, name, account_type, report_group, description } = req.body;
        await db.query(
            `UPDATE gl_categories SET code=?, name=?, account_type=?, report_group=?, description=?, updated_at=NOW() WHERE id=?`,
            [code, name, account_type, report_group, description || null, req.params.id]
        );
        res.json({ success: true });
    } catch (e) { res.status(500).json({ message: e.message }); }
};

exports.deleteCategory = async (req, res) => {
    try {
        await db.query(`DELETE FROM gl_categories WHERE id=?`, [req.params.id]);
        res.json({ success: true });
    } catch (e) { res.status(500).json({ message: e.message }); }
};

// ═══════════════════════════════════════════════════════════════════════════
// 3. COST CENTERS
// ═══════════════════════════════════════════════════════════════════════════
exports.getCostCenters = async (req, res) => {
    try {
        const { search } = req.query;
        let q = `SELECT cc.*, d.department_name FROM cost_centers cc LEFT JOIN departments d ON cc.department_id = d.id WHERE 1=1`;
        const params = [];
        if (search) { q += ` AND (cc.code LIKE ? OR cc.name LIKE ? OR d.department_name LIKE ?)`; params.push(`%${search}%`, `%${search}%`, `%${search}%`); }
        q += ` ORDER BY cc.code ASC`;
        const [rows] = await db.query(q, params);
        res.json({ success: true, data: serialize(rows) });
    } catch (e) { res.status(500).json({ message: e.message }); }
};

exports.createCostCenter = async (req, res) => {
    try {
        const { code, name, department_id, manager_name, budget_limit, status, description } = req.body;
        const [ins] = await db.query(
            `INSERT INTO cost_centers (code, name, department_id, manager_name, budget_limit, status, description) VALUES (?, ?, ?, ?, ?, ?, ?)`,
            [code, name, department_id || null, manager_name || null, budget_limit || 0, status || 'Active', description || null]
        );
        res.status(201).json({ success: true, id: ins.insertId });
    } catch (e) { res.status(500).json({ message: e.message }); }
};

exports.updateCostCenter = async (req, res) => {
    try {
        const { code, name, department_id, manager_name, budget_limit, status, description } = req.body;
        await db.query(
            `UPDATE cost_centers SET code=?, name=?, department_id=?, manager_name=?, budget_limit=?, status=?, description=?, updated_at=NOW() WHERE id=?`,
            [code, name, department_id || null, manager_name || null, budget_limit || 0, status || 'Active', description || null, req.params.id]
        );
        res.json({ success: true });
    } catch (e) { res.status(500).json({ message: e.message }); }
};

exports.deleteCostCenter = async (req, res) => {
    try {
        await db.query(`DELETE FROM cost_centers WHERE id=?`, [req.params.id]);
        res.json({ success: true });
    } catch (e) { res.status(500).json({ message: e.message }); }
};

// ═══════════════════════════════════════════════════════════════════════════
// 4. GL BUDGETING & BUDGETING CC (with Realization from GL)
// ═══════════════════════════════════════════════════════════════════════════
exports.getBudgets = async (req, res) => {
    try {
        const { year, department_id } = req.query;
        let q = `
            SELECT b.*, c.code AS coa_code, c.name AS coa_name, c.type AS coa_type, d.department_name,
                   COALESCE((
                       SELECT SUM(CASE WHEN c.normal_balance='Credit' THEN jl.credit - jl.debit ELSE jl.debit - jl.credit END)
                       FROM journal_entry_lines jl
                       JOIN journal_entries je ON jl.journal_id = je.id
                       WHERE jl.account_id = b.coa_id AND je.status = 'Posted'
                         AND YEAR(je.date) = b.year
                         AND (b.month = 0 OR MONTH(je.date) = b.month)
                         AND (b.department_id IS NULL OR COALESCE(jl.department_id, je.department_id) = b.department_id)
                   ), 0) AS realized_amount
            FROM gl_budgeting b
            JOIN chart_of_accounts c ON b.coa_id = c.id
            LEFT JOIN departments d ON b.department_id = d.id
            WHERE 1=1
        `;
        const params = [];
        if (year) { q += ` AND b.year = ?`; params.push(Number(year)); }
        if (department_id) { q += ` AND b.department_id = ?`; params.push(Number(department_id)); }
        q += ` ORDER BY b.year DESC, b.month ASC, c.code ASC`;
        const [rows] = await db.query(q, params);
        res.json({ success: true, data: serialize(rows) });
    } catch (e) { res.status(500).json({ message: e.message }); }
};

exports.createBudget = async (req, res) => {
    try {
        const { year, month, coa_id, department_id, amount, note, status } = req.body;
        const [ins] = await db.query(
            `INSERT INTO gl_budgeting (year, month, coa_id, department_id, amount, note, status) VALUES (?, ?, ?, ?, ?, ?, ?)`,
            [year || new Date().getFullYear(), month || 0, coa_id, department_id || null, amount || 0, note || null, status || 'Active']
        );
        res.status(201).json({ success: true, id: ins.insertId });
    } catch (e) { res.status(500).json({ message: e.message }); }
};

exports.updateBudget = async (req, res) => {
    try {
        const { year, month, coa_id, department_id, amount, note, status } = req.body;
        await db.query(
            `UPDATE gl_budgeting SET year=?, month=?, coa_id=?, department_id=?, amount=?, note=?, status=?, updated_at=NOW() WHERE id=?`,
            [year, month || 0, coa_id, department_id || null, amount || 0, note || null, status || 'Active', req.params.id]
        );
        res.json({ success: true });
    } catch (e) { res.status(500).json({ message: e.message }); }
};

exports.deleteBudget = async (req, res) => {
    try {
        await db.query(`DELETE FROM gl_budgeting WHERE id=?`, [req.params.id]);
        res.json({ success: true });
    } catch (e) { res.status(500).json({ message: e.message }); }
};

exports.getBudgetingCC = async (req, res) => {
    try {
        const { year, cost_center_id } = req.query;
        let q = `
            SELECT b.*, cc.code AS cc_code, cc.name AS cc_name, c.code AS coa_code, c.name AS coa_name,
                   COALESCE((
                       SELECT SUM(jl.debit - jl.credit)
                       FROM journal_entry_lines jl
                       JOIN journal_entries je ON jl.journal_id = je.id
                       WHERE je.status = 'Posted'
                         AND YEAR(je.date) = b.year
                         AND (b.month = 0 OR MONTH(je.date) = b.month)
                         AND COALESCE(jl.cost_center_id, je.cost_center_id) = b.cost_center_id
                         AND (b.coa_id IS NULL OR jl.account_id = b.coa_id)
                   ), 0) AS realized_amount
            FROM gl_budgeting_cc b
            JOIN cost_centers cc ON b.cost_center_id = cc.id
            LEFT JOIN chart_of_accounts c ON b.coa_id = c.id
            WHERE 1=1
        `;
        const params = [];
        if (year) { q += ` AND b.year = ?`; params.push(Number(year)); }
        if (cost_center_id) { q += ` AND b.cost_center_id = ?`; params.push(Number(cost_center_id)); }
        q += ` ORDER BY b.year DESC, b.month ASC, cc.code ASC`;
        const [rows] = await db.query(q, params);
        res.json({ success: true, data: serialize(rows) });
    } catch (e) { res.status(500).json({ message: e.message }); }
};

exports.createBudgetingCC = async (req, res) => {
    try {
        const { year, month, cost_center_id, coa_id, amount, note, status } = req.body;
        const [ins] = await db.query(
            `INSERT INTO gl_budgeting_cc (year, month, cost_center_id, coa_id, amount, note, status) VALUES (?, ?, ?, ?, ?, ?, ?)`,
            [year || new Date().getFullYear(), month || 0, cost_center_id, coa_id || null, amount || 0, note || null, status || 'Active']
        );
        res.status(201).json({ success: true, id: ins.insertId });
    } catch (e) { res.status(500).json({ message: e.message }); }
};

exports.updateBudgetingCC = async (req, res) => {
    try {
        const { year, month, cost_center_id, coa_id, amount, note, status } = req.body;
        await db.query(
            `UPDATE gl_budgeting_cc SET year=?, month=?, cost_center_id=?, coa_id=?, amount=?, note=?, status=?, updated_at=NOW() WHERE id=?`,
            [year, month || 0, cost_center_id, coa_id || null, amount || 0, note || null, status || 'Active', req.params.id]
        );
        res.json({ success: true });
    } catch (e) { res.status(500).json({ message: e.message }); }
};

exports.deleteBudgetingCC = async (req, res) => {
    try {
        await db.query(`DELETE FROM gl_budgeting_cc WHERE id=?`, [req.params.id]);
        res.json({ success: true });
    } catch (e) { res.status(500).json({ message: e.message }); }
};

// ═══════════════════════════════════════════════════════════════════════════
// 5. RUMUS RASIO KEUANGAN
// ═══════════════════════════════════════════════════════════════════════════
exports.getRatios = async (req, res) => {
    try {
        const { start_date, end_date } = req.query;
        const result = await accountingService.getFinancialRatiosReport(db, { startDate: start_date, endDate: end_date });
        res.json({ success: true, data: serialize(result.ratios), metrics: serialize(result.metrics) });
    } catch (e) { res.status(500).json({ message: e.message }); }
};

exports.createRatio = async (req, res) => {
    try {
        const { code, name, category, formula_description, numerator_type, denominator_type, multiplier, target_value, unit, is_active } = req.body;
        const [ins] = await db.query(
            `INSERT INTO financial_ratios (code, name, category, formula_description, numerator_type, denominator_type, multiplier, target_value, unit, is_active)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [code, name, category || 'Profitabilitas', formula_description || '', numerator_type || 'NET_INCOME', denominator_type || 'NET_REVENUE', multiplier ?? 100, target_value ?? 0, unit || '%', is_active ?? 1]
        );
        res.status(201).json({ success: true, id: ins.insertId });
    } catch (e) { res.status(500).json({ message: e.message }); }
};

exports.updateRatio = async (req, res) => {
    try {
        const { code, name, category, formula_description, numerator_type, denominator_type, multiplier, target_value, unit, is_active } = req.body;
        await db.query(
            `UPDATE financial_ratios SET code=?, name=?, category=?, formula_description=?, numerator_type=?, denominator_type=?, multiplier=?, target_value=?, unit=?, is_active=?, updated_at=NOW() WHERE id=?`,
            [code, name, category, formula_description, numerator_type, denominator_type, multiplier ?? 100, target_value ?? 0, unit || '%', is_active ?? 1, req.params.id]
        );
        res.json({ success: true });
    } catch (e) { res.status(500).json({ message: e.message }); }
};

exports.deleteRatio = async (req, res) => {
    try {
        await db.query(`DELETE FROM financial_ratios WHERE id=?`, [req.params.id]);
        res.json({ success: true });
    } catch (e) { res.status(500).json({ message: e.message }); }
};

// ═══════════════════════════════════════════════════════════════════════════
// 6. GL TEMPLATES & GL ACCOUNT MAPPINGS
// ═══════════════════════════════════════════════════════════════════════════
exports.getTemplates = async (req, res) => {
    try {
        const [rows] = await db.query(`SELECT * FROM gl_templates ORDER BY id ASC`);
        res.json({ success: true, data: serialize(rows.map(r => ({ ...r, lines: safeJson(r.lines_json, []) }))) });
    } catch (e) { res.status(500).json({ message: e.message }); }
};

exports.createTemplate = async (req, res) => {
    try {
        const { code, name, module, description, is_active, lines } = req.body;
        const [ins] = await db.query(
            `INSERT INTO gl_templates (code, name, module, description, is_active, lines_json) VALUES (?, ?, ?, ?, ?, ?)`,
            [code, name, module || 'General Ledger', description || null, is_active ?? 1, JSON.stringify(lines || [])]
        );
        res.status(201).json({ success: true, id: ins.insertId });
    } catch (e) { res.status(500).json({ message: e.message }); }
};

exports.updateTemplate = async (req, res) => {
    try {
        const { code, name, module, description, is_active, lines } = req.body;
        await db.query(
            `UPDATE gl_templates SET code=?, name=?, module=?, description=?, is_active=?, lines_json=?, updated_at=NOW() WHERE id=?`,
            [code, name, module, description || null, is_active ?? 1, JSON.stringify(lines || []), req.params.id]
        );
        res.json({ success: true });
    } catch (e) { res.status(500).json({ message: e.message }); }
};

exports.deleteTemplate = async (req, res) => {
    try {
        await db.query(`DELETE FROM gl_templates WHERE id=?`, [req.params.id]);
        res.json({ success: true });
    } catch (e) { res.status(500).json({ message: e.message }); }
};

exports.getMappings = async (req, res) => {
    try {
        const [rows] = await db.query(`
            SELECT m.*, c.code AS coa_code, c.name AS coa_name, c.type AS coa_type
            FROM gl_account_mappings m
            LEFT JOIN chart_of_accounts c ON m.coa_id = c.id
            ORDER BY m.module ASC, m.id ASC
        `);
        res.json({ success: true, data: serialize(rows) });
    } catch (e) { res.status(500).json({ message: e.message }); }
};

exports.updateMappings = async (req, res) => {
    const conn = await db.getConnection();
    try {
        await conn.beginTransaction();
        const mappings = Array.isArray(req.body.mappings) ? req.body.mappings : [];
        for (const m of mappings) {
            await conn.query(`UPDATE gl_account_mappings SET coa_id = ?, updated_at = NOW() WHERE mapping_key = ?`, [m.coa_id || null, m.mapping_key]);
        }
        await conn.commit();
        res.json({ success: true, message: 'Mapping akun GL default berhasil disimpan' });
    } catch (e) { await conn.rollback(); res.status(500).json({ message: e.message }); }
    finally { conn.release(); }
};

// ═══════════════════════════════════════════════════════════════════════════
// 7. TRANSAKSI G.L. (Journal Entries Header & Lines + Buku Besar)
// ═══════════════════════════════════════════════════════════════════════════
exports.getTransactions = async (req, res) => {
    try {
        const { search, page = 1, limit = 20, source_type, journal_type, start_date, end_date } = req.query;
        const offset = (parseInt(page, 10) - 1) * parseInt(limit, 10);

        let where = `WHERE 1=1`;
        const params = [];
        if (search) {
            where += ` AND (je.reference LIKE ? OR je.description LIKE ? OR je.source_type LIKE ?)`;
            params.push(`%${search}%`, `%${search}%`, `%${search}%`);
        }
        if (source_type && source_type !== 'all') {
            where += ` AND je.source_type = ?`;
            params.push(source_type);
        }
        if (journal_type && journal_type !== 'all') {
            where += ` AND je.journal_type = ?`;
            params.push(journal_type);
        }
        if (start_date) { where += ` AND je.date >= ?`; params.push(start_date); }
        if (end_date) { where += ` AND je.date <= ?`; params.push(end_date); }

        const [cnt] = await db.query(`SELECT COUNT(*) AS cnt FROM journal_entries je ${where}`, params);
        const [rows] = await db.query(`
            SELECT je.*, DATE_FORMAT(je.date, '%Y-%m-%d') AS date_str,
                   d.department_name, cc.name AS cost_center_name,
                   COALESCE((SELECT SUM(jl.debit) FROM journal_entry_lines jl WHERE jl.journal_id = je.id), 0) AS total_debit,
                   COALESCE((SELECT SUM(jl.credit) FROM journal_entry_lines jl WHERE jl.journal_id = je.id), 0) AS total_credit,
                   (SELECT COUNT(*) FROM journal_entry_lines jl WHERE jl.journal_id = je.id) AS line_count
            FROM journal_entries je
            LEFT JOIN departments d ON je.department_id = d.id
            LEFT JOIN cost_centers cc ON je.cost_center_id = cc.id
            ${where}
            ORDER BY je.date DESC, je.id DESC
            LIMIT ? OFFSET ?
        `, [...params, parseInt(limit, 10), offset]);

        res.json({
            success: true,
            data: serialize(rows),
            total: cnt[0].cnt,
            current_page: parseInt(page, 10),
            last_page: Math.max(1, Math.ceil(cnt[0].cnt / parseInt(limit, 10)))
        });
    } catch (e) { res.status(500).json({ message: e.message }); }
};

exports.getTransactionById = async (req, res) => {
    try {
        const [rows] = await db.query(`
            SELECT je.*, DATE_FORMAT(je.date, '%Y-%m-%d') AS date_str,
                   d.department_name, cc.name AS cost_center_name
            FROM journal_entries je
            LEFT JOIN departments d ON je.department_id = d.id
            LEFT JOIN cost_centers cc ON je.cost_center_id = cc.id
            WHERE je.id = ?
        `, [req.params.id]);
        if (rows.length === 0) return res.status(404).json({ message: 'Jurnal tidak ditemukan' });

        const [lines] = await db.query(`
            SELECT jl.*, c.code AS account_code, c.name AS account_name, c.type AS account_type,
                   d.department_name, cc.name AS cost_center_name
            FROM journal_entry_lines jl
            JOIN chart_of_accounts c ON jl.account_id = c.id
            LEFT JOIN departments d ON jl.department_id = d.id
            LEFT JOIN cost_centers cc ON jl.cost_center_id = cc.id
            WHERE jl.journal_id = ?
            ORDER BY jl.debit DESC, jl.id ASC
        `, [req.params.id]);

        res.json({ success: true, data: serialize({ ...rows[0], lines }) });
    } catch (e) { res.status(500).json({ message: e.message }); }
};

exports.createTransaction = async (req, res) => {
    const conn = await db.getConnection();
    try {
        await conn.beginTransaction();
        const { reference, date, description, department_id, cost_center_id, lines } = req.body;
        const result = await accountingService.postJournal(conn, {
            reference,
            date,
            description,
            sourceType: 'manual_gl',
            sourceId: null,
            journalType: 'MANUAL',
            departmentId: department_id || null,
            costCenterId: cost_center_id || null,
            createdBy: req.user?.id || null,
            lines: lines || []
        });
        await conn.commit();
        res.status(201).json({ success: true, data: result, message: 'Jurnal manual berhasil diposting ke Buku Besar' });
    } catch (e) {
        await conn.rollback();
        res.status(400).json({ message: e.message });
    } finally {
        conn.release();
    }
};

exports.updateTransaction = async (req, res) => {
    const conn = await db.getConnection();
    try {
        await conn.beginTransaction();
        const { id } = req.params;
        const [existing] = await conn.query(`SELECT * FROM journal_entries WHERE id = ?`, [id]);
        if (existing.length === 0) return res.status(404).json({ message: 'Jurnal tidak ditemukan' });
        if (existing[0].journal_type === 'AUTO') {
            return res.status(400).json({ message: 'Jurnal Otomatis tidak dapat diedit langsung; ubah dari dokumen transaksi asalnya.' });
        }

        const { reference, date, description, department_id, cost_center_id, lines } = req.body;
        const filteredLines = (lines || []).filter(l => accountingService.toNum(l.debit) > 0 || accountingService.toNum(l.credit) > 0);
        const totalD = accountingService.round2(filteredLines.reduce((s, l) => s + accountingService.toNum(l.debit), 0));
        const totalC = accountingService.round2(filteredLines.reduce((s, l) => s + accountingService.toNum(l.credit), 0));
        if (Math.abs(totalD - totalC) > 1.0) throw new Error(`Jurnal tidak seimbang: Debit ${totalD} != Kredit ${totalC}`);

        const [oldLines] = await conn.query(`SELECT account_id FROM journal_entry_lines WHERE journal_id = ?`, [id]);
        await conn.query(
            `UPDATE journal_entries SET reference=?, date=?, description=?, department_id=?, cost_center_id=?, updated_at=NOW() WHERE id=?`,
            [reference || existing[0].reference, accountingService.formatDate(date), description || '', department_id || null, cost_center_id || null, id]
        );
        await conn.query(`DELETE FROM journal_entry_lines WHERE journal_id = ?`, [id]);
        for (const l of filteredLines) {
            await conn.query(
                `INSERT INTO journal_entry_lines (journal_id, account_id, debit, credit, description, department_id, cost_center_id, created_at, updated_at)
                 VALUES (?, ?, ?, ?, ?, ?, ?, NOW(), NOW())`,
                [id, l.account_id, accountingService.round2(l.debit), accountingService.round2(l.credit), l.description || description || '', l.department_id || department_id || null, l.cost_center_id || cost_center_id || null]
            );
        }
        await accountingService.syncBankBalancesByCoaIds(conn, [...oldLines.map(r => r.account_id), ...filteredLines.map(l => l.account_id)]);
        await conn.commit();
        res.json({ success: true, message: 'Jurnal berhasil diperbarui' });
    } catch (e) {
        await conn.rollback();
        res.status(400).json({ message: e.message });
    } finally {
        conn.release();
    }
};

exports.deleteTransaction = async (req, res) => {
    const conn = await db.getConnection();
    try {
        await conn.beginTransaction();
        const { id } = req.params;
        const [existing] = await conn.query(`SELECT * FROM journal_entries WHERE id = ?`, [id]);
        if (existing.length === 0) return res.status(404).json({ message: 'Jurnal tidak ditemukan' });
        if (existing[0].journal_type === 'AUTO') {
            return res.status(400).json({ message: 'Jurnal Otomatis hanya terhapus jika transaksi asalnya dihapus.' });
        }
        const [oldLines] = await conn.query(`SELECT account_id FROM journal_entry_lines WHERE journal_id = ?`, [id]);
        await conn.query(`DELETE FROM journal_entries WHERE id = ?`, [id]);
        await accountingService.syncBankBalancesByCoaIds(conn, oldLines.map(r => r.account_id));
        await conn.commit();
        res.json({ success: true, message: 'Jurnal manual berhasil dihapus' });
    } catch (e) {
        await conn.rollback();
        res.status(400).json({ message: e.message });
    } finally {
        conn.release();
    }
};

// ═══════════════════════════════════════════════════════════════════════════
// 8. LEDGER & FINANCIAL STATEMENTS
// ═══════════════════════════════════════════════════════════════════════════
exports.getLedger = async (req, res) => {
    try {
        const { account_id, start_date, end_date, department_id, cost_center_id } = req.query;
        const data = await accountingService.getGeneralLedger(db, {
            accountId: account_id,
            startDate: start_date,
            endDate: end_date,
            departmentId: department_id,
            costCenterId: cost_center_id
        });
        res.json({ success: true, data: serialize(data) });
    } catch (e) { res.status(400).json({ message: e.message }); }
};

exports.getTrialBalance = async (req, res) => {
    try {
        const { start_date, end_date, include_zero } = req.query;
        const data = await accountingService.getTrialBalance(db, {
            startDate: start_date,
            endDate: end_date,
            includeZero: include_zero === 'true' || include_zero === '1'
        });
        res.json({ success: true, data: serialize(data) });
    } catch (e) { res.status(500).json({ message: e.message }); }
};

exports.getProfitLoss = async (req, res) => {
    try {
        const { start_date, end_date, department_id, cost_center_id } = req.query;
        const data = await accountingService.getProfitAndLoss(db, {
            startDate: start_date,
            endDate: end_date,
            departmentId: department_id,
            costCenterId: cost_center_id
        });
        res.json({ success: true, data: serialize(data) });
    } catch (e) { res.status(500).json({ message: e.message }); }
};

exports.getBalanceSheet = async (req, res) => {
    try {
        const { as_of_date } = req.query;
        const data = await accountingService.getBalanceSheet(db, { asOfDate: as_of_date });
        res.json({ success: true, data: serialize(data) });
    } catch (e) { res.status(500).json({ message: e.message }); }
};

exports.getCashFlow = async (req, res) => {
    try {
        const { start_date, end_date } = req.query;
        const data = await accountingService.getCashFlow(db, { startDate: start_date, endDate: end_date });
        res.json({ success: true, data: serialize(data) });
    } catch (e) { res.status(500).json({ message: e.message }); }
};

function safeJson(str, fallback) {
    try { return str ? JSON.parse(str) : fallback; } catch { return fallback; }
}
