const db = require('../config/db');
const accountingService = require('../services/accountingService');

const serialize = (data) => JSON.parse(JSON.stringify(data, (k, v) => (typeof v === 'bigint' ? v.toString() : v)));

async function genCashRef(conn, prefix, dateStr) {
    const d = dateStr ? new Date(dateStr) : new Date();
    const yy = String(d.getFullYear()).slice(-2);
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const like = `${prefix}/${yy}/${mm}/%`;
    const [rows] = await conn.query(`SELECT reference FROM cash_transactions WHERE reference LIKE ? ORDER BY id DESC LIMIT 1`, [like]);
    let seq = 1;
    if (rows.length > 0) {
        const last = parseInt(String(rows[0].reference).split('/').pop(), 10);
        if (!isNaN(last)) seq = last + 1;
    }
    return `${prefix}/${yy}/${mm}/${String(seq).padStart(4, '0')}`;
}

exports.getCashTransactions = async (req, res) => {
    try {
        const { search, type, page = 1, limit = 20, start_date, end_date } = req.query;
        const offset = (parseInt(page, 10) - 1) * parseInt(limit, 10);

        let where = `WHERE 1=1`;
        const params = [];
        if (search) {
            where += ` AND (ct.reference LIKE ? OR ct.payee LIKE ? OR ct.description LIKE ?)`;
            params.push(`%${search}%`, `%${search}%`, `%${search}%`);
        }
        if (type && type !== 'all') {
            where += ` AND ct.transaction_type = ?`;
            params.push(type);
        }
        if (start_date) { where += ` AND ct.date >= ?`; params.push(start_date); }
        if (end_date) { where += ` AND ct.date <= ?`; params.push(end_date); }

        const [cnt] = await db.query(`SELECT COUNT(*) AS cnt FROM cash_transactions ct ${where}`, params);
        const [rows] = await db.query(`
            SELECT ct.*, DATE_FORMAT(ct.date, '%Y-%m-%d') AS date_str,
                   fb.name AS from_bank_name, fb.code AS from_bank_code,
                   tb.name AS to_bank_name, tb.code AS to_bank_code,
                   c.code AS coa_code, c.name AS coa_name,
                   d.department_name, je.reference AS journal_reference
            FROM cash_transactions ct
            LEFT JOIN bank_accounts fb ON ct.from_bank_id = fb.id
            LEFT JOIN bank_accounts tb ON ct.to_bank_id = tb.id
            LEFT JOIN chart_of_accounts c ON ct.coa_id = c.id
            LEFT JOIN departments d ON ct.department_id = d.id
            LEFT JOIN journal_entries je ON ct.journal_id = je.id
            ${where}
            ORDER BY ct.date DESC, ct.id DESC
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

exports.getCashTransactionById = async (req, res) => {
    try {
        const [rows] = await db.query(`
            SELECT ct.*, DATE_FORMAT(ct.date, '%Y-%m-%d') AS date_str,
                   fb.name AS from_bank_name, tb.name AS to_bank_name,
                   c.code AS coa_code, c.name AS coa_name, d.department_name
            FROM cash_transactions ct
            LEFT JOIN bank_accounts fb ON ct.from_bank_id = fb.id
            LEFT JOIN bank_accounts tb ON ct.to_bank_id = tb.id
            LEFT JOIN chart_of_accounts c ON ct.coa_id = c.id
            LEFT JOIN departments d ON ct.department_id = d.id
            WHERE ct.id = ?
        `, [req.params.id]);
        if (rows.length === 0) return res.status(404).json({ message: 'Transaksi Kas tidak ditemukan' });
        const row = rows[0];
        let items = [];
        try { items = row.items_json ? JSON.parse(row.items_json) : []; } catch {}
        res.json({ success: true, data: serialize({ ...row, items }) });
    } catch (e) { res.status(500).json({ message: e.message }); }
};

exports.createCashTransaction = async (req, res) => {
    const conn = await db.getConnection();
    try {
        await conn.beginTransaction();
        const {
            reference, date, transaction_type, from_bank_id, to_bank_id,
            coa_id, department_id, cost_center_id, payee, description,
            amount, currency_id, rate, items
        } = req.body;

        const txType = (transaction_type || 'OUT').toUpperCase();
        const txDate = accountingService.formatDate(date);
        const prefix = txType === 'TRANSFER' ? 'TRF' : txType === 'IN' ? 'KM' : 'KK';
        const finalRef = reference || await genCashRef(conn, prefix, txDate);

        // Compute total amount from items[] if supplied, else direct amount
        const lineItems = Array.isArray(items) && items.length > 0 ? items : [];
        const totalAmt = lineItems.length > 0
            ? accountingService.round2(lineItems.reduce((s, it) => s + accountingService.toNum(it.amount) * accountingService.toNum(it.rate || rate || 1), 0))
            : accountingService.round2(accountingService.toNum(amount) * accountingService.toNum(rate || 1));

        if (totalAmt <= 0) throw new Error('Nominal transaksi harus lebih dari 0');

        const [ins] = await conn.query(
            `INSERT INTO cash_transactions (reference, date, transaction_type, from_bank_id, to_bank_id, coa_id, department_id, cost_center_id, payee, description, amount, currency_id, rate, status, items_json, created_by, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Posted', ?, ?, NOW(), NOW())`,
            [finalRef, txDate, txType, from_bank_id || null, to_bank_id || null, coa_id || null, department_id || null, cost_center_id || null, payee || null, description || null, totalAmt, currency_id || 1, rate || 1, lineItems.length ? JSON.stringify(lineItems) : null, req.user?.id || null]
        );
        const txId = ins.insertId;

        // Build balanced double-entry journal lines
        const journalLines = [];
        if (txType === 'TRANSFER') {
            if (!from_bank_id || !to_bank_id || String(from_bank_id) === String(to_bank_id)) {
                throw new Error('Pilih rekening asal dan rekening tujuan yang berbeda untuk transfer kas/bank');
            }
            const srcCoa = await accountingService.resolveBankCoaId(conn, from_bank_id, 'kas_besar', '11102');
            const dstCoa = await accountingService.resolveBankCoaId(conn, to_bank_id, 'bank_default', '11110');
            journalLines.push({ account_id: dstCoa, debit: totalAmt, credit: 0, description: `Transfer masuk ke rekening tujuan (${finalRef})` });
            journalLines.push({ account_id: srcCoa, debit: 0, credit: totalAmt, description: `Transfer keluar dari rekening asal (${finalRef})` });
        } else if (txType === 'IN' || txType === 'OPENING') {
            if (lineItems.length > 0) {
                for (const it of lineItems) {
                    const amt = accountingService.round2(accountingService.toNum(it.amount) * accountingService.toNum(it.rate || 1));
                    if (amt <= 0) continue;
                    const bankCoa = await accountingService.resolveBankCoaId(conn, it.bank_account_id || to_bank_id || from_bank_id, 'kas_besar', '11102');
                    const counterCoa = await accountingService.resolveCoaId(conn, it.coa_id || coa_id, txType === 'OPENING' ? 'modal_disetor' : 'pendapatan_lain', txType === 'OPENING' ? '31000' : '42000');
                    journalLines.push({ account_id: bankCoa, debit: amt, credit: 0, description: it.description || description || `Kas Masuk ${finalRef}` });
                    journalLines.push({ account_id: counterCoa, debit: 0, credit: amt, description: it.description || description || `Sumber Kas Masuk ${finalRef}` });
                }
            } else {
                const bankCoa = await accountingService.resolveBankCoaId(conn, to_bank_id || from_bank_id, 'kas_besar', '11102');
                const counterCoa = await accountingService.resolveCoaId(conn, coa_id, txType === 'OPENING' ? 'modal_disetor' : 'pendapatan_lain', txType === 'OPENING' ? '31000' : '42000');
                journalLines.push({ account_id: bankCoa, debit: totalAmt, credit: 0, description: description || `Penerimaan Kas ${finalRef}` });
                journalLines.push({ account_id: counterCoa, debit: 0, credit: totalAmt, description: description || `Akun Lawan ${finalRef}` });
            }
        } else {
            // OUT (Keluar Kas / Beban Operasional / Gaji / Utilitas)
            if (lineItems.length > 0) {
                for (const it of lineItems) {
                    const amt = accountingService.round2(accountingService.toNum(it.amount) * accountingService.toNum(it.rate || 1));
                    if (amt <= 0) continue;
                    const bankCoa = await accountingService.resolveBankCoaId(conn, it.bank_account_id || from_bank_id, 'kas_besar', '11102');
                    const expenseCoa = await accountingService.resolveCoaId(conn, it.coa_id || coa_id, 'beban_operasional', '61000');
                    journalLines.push({ account_id: expenseCoa, debit: amt, credit: 0, description: it.description || description || `Pengeluaran Kas ${finalRef}` });
                    journalLines.push({ account_id: bankCoa, debit: 0, credit: amt, description: it.description || description || `Kas/Bank Keluar ${finalRef}` });
                }
            } else {
                const bankCoa = await accountingService.resolveBankCoaId(conn, from_bank_id, 'kas_besar', '11102');
                const expenseCoa = await accountingService.resolveCoaId(conn, coa_id, 'beban_operasional', '61000');
                journalLines.push({ account_id: expenseCoa, debit: totalAmt, credit: 0, description: description || `Pengeluaran Kas ${finalRef}` });
                journalLines.push({ account_id: bankCoa, debit: 0, credit: totalAmt, description: description || `Kas/Bank Keluar ${finalRef}` });
            }
        }

        const posted = await accountingService.postJournal(conn, {
            reference: `JV/${finalRef}`,
            date: txDate,
            description: `${txType === 'TRANSFER' ? 'Transfer Kas/Bank' : txType === 'IN' ? 'Kas/Bank Masuk' : 'Kas/Bank Keluar'} - ${payee || description || finalRef}`,
            sourceType: txType === 'TRANSFER' ? 'cash_transfer' : 'cash_transactions',
            sourceId: txId,
            journalType: 'AUTO',
            departmentId: department_id || null,
            costCenterId: cost_center_id || null,
            createdBy: req.user?.id || null,
            lines: journalLines
        });

        await conn.query(`UPDATE cash_transactions SET journal_id = ? WHERE id = ?`, [posted?.journalId || null, txId]);
        await conn.commit();
        res.status(201).json({ success: true, id: txId, reference: finalRef, journal: posted, message: 'Transaksi Kas/Bank & Jurnal Otomatis berhasil disimpan' });
    } catch (e) {
        await conn.rollback();
        res.status(400).json({ message: e.message });
    } finally {
        conn.release();
    }
};

exports.deleteCashTransaction = async (req, res) => {
    const conn = await db.getConnection();
    try {
        await conn.beginTransaction();
        const { id } = req.params;
        const [rows] = await conn.query(`SELECT * FROM cash_transactions WHERE id = ?`, [id]);
        if (rows.length === 0) return res.status(404).json({ message: 'Data tidak ditemukan' });
        const tx = rows[0];
        await accountingService.deleteJournalBySource(conn, tx.transaction_type === 'TRANSFER' ? 'cash_transfer' : 'cash_transactions', id);
        await conn.query(`DELETE FROM cash_transactions WHERE id = ?`, [id]);
        await conn.commit();
        res.json({ success: true, message: 'Transaksi Kas & Jurnal terkait berhasil dihapus' });
    } catch (e) {
        await conn.rollback();
        res.status(500).json({ message: e.message });
    } finally {
        conn.release();
    }
};

// ═══════════════════════════════════════════════════════════════════════════
// BANK RECONCILIATIONS
// ═══════════════════════════════════════════════════════════════════════════
exports.getReconciliations = async (req, res) => {
    try {
        const [rows] = await db.query(`
            SELECT r.*, DATE_FORMAT(r.reconciliation_date, '%Y-%m-%d') AS date_str,
                   b.name AS bank_name, b.code AS bank_code, b.account_number, c.code AS currency_code,
                   je.reference AS journal_reference
            FROM bank_reconciliations r
            JOIN bank_accounts b ON r.bank_account_id = b.id
            LEFT JOIN currencies c ON b.currency_id = c.id
            LEFT JOIN journal_entries je ON r.journal_id = je.id
            ORDER BY r.reconciliation_date DESC, r.id DESC
        `);
        res.json({ success: true, data: serialize(rows) });
    } catch (e) { res.status(500).json({ message: e.message }); }
};

exports.getReconciliationPreview = async (req, res) => {
    try {
        const { bank_account_id, month, year } = req.query;
        if (!bank_account_id) return res.status(400).json({ message: 'bank_account_id wajib diisi' });
        const [banks] = await db.query(`SELECT * FROM bank_accounts WHERE id = ? LIMIT 1`, [bank_account_id]);
        if (banks.length === 0) return res.status(404).json({ message: 'Rekening bank tidak ditemukan' });
        const bank = banks[0];

        const m = parseInt(month || (new Date().getMonth() + 1), 10);
        const y = parseInt(year || new Date().getFullYear(), 10);
        const endDate = new Date(y, m, 0).toISOString().slice(0, 10);
        const startDate = `${y}-${String(m).padStart(2, '0')}-01`;

        let ledger = { opening_balance: 0, closing_balance: 0, movements: [] };
        if (bank.coa_id) {
            ledger = await accountingService.getGeneralLedger(db, {
                accountId: bank.coa_id,
                startDate,
                endDate
            });
        }
        const systemBalance = accountingService.round2(accountingService.toNum(bank.opening_balance) + accountingService.toNum(ledger.closing_balance));
        res.json({
            success: true,
            data: serialize({
                bank,
                period_month: m,
                period_year: y,
                opening_balance: accountingService.round2(accountingService.toNum(bank.opening_balance) + accountingService.toNum(ledger.opening_balance)),
                system_balance: systemBalance,
                movements: ledger.movements
            })
        });
    } catch (e) { res.status(500).json({ message: e.message }); }
};

exports.createReconciliation = async (req, res) => {
    const conn = await db.getConnection();
    try {
        await conn.beginTransaction();
        const {
            reference, bank_account_id, reconciliation_date, period_month, period_year,
            system_balance, statement_balance, admin_fee, interest_income, note, items
        } = req.body;

        const recDate = accountingService.formatDate(reconciliation_date);
        const ref = reference || `REK/${String(period_year).slice(-2)}/${String(period_month).padStart(2, '0')}/${String(Date.now()).slice(-4)}`;
        const sysBal = accountingService.round2(system_balance);
        const stmtBal = accountingService.round2(statement_balance);
        const fee = accountingService.round2(admin_fee);
        const interest = accountingService.round2(interest_income);
        const diff = accountingService.round2(stmtBal - (sysBal + interest - fee));

        const [ins] = await conn.query(
            `INSERT INTO bank_reconciliations (reference, bank_account_id, reconciliation_date, period_month, period_year, system_balance, statement_balance, difference, admin_fee, interest_income, status, note, items_json, created_by)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [ref, bank_account_id, recDate, period_month || new Date().getMonth() + 1, period_year || new Date().getFullYear(), sysBal, stmtBal, diff, fee, interest, Math.abs(diff) < 1 ? 'Reconciled' : 'Pending Review', note || null, items ? JSON.stringify(items) : null, req.user?.id || null]
        );
        const recId = ins.insertId;

        // Post automatic journal for bank admin fees and/or interest income
        const bankCoa = await accountingService.resolveBankCoaId(conn, bank_account_id, 'bank_default', '11110');
        const lines = [];
        if (fee > 0) {
            const feeCoa = await accountingService.resolveCoaId(conn, null, 'beban_admin_bank', '62100');
            lines.push({ account_id: feeCoa, debit: fee, credit: 0, description: `Biaya Admin Bank Rekonsiliasi ${ref}` });
            lines.push({ account_id: bankCoa, debit: 0, credit: fee, description: `Potongan Admin Bank ${ref}` });
        }
        if (interest > 0) {
            const incCoa = await accountingService.resolveCoaId(conn, null, 'pendapatan_lain', '42000');
            lines.push({ account_id: bankCoa, debit: interest, credit: 0, description: `Pendapatan Jasa Giro/Bunga Bank ${ref}` });
            lines.push({ account_id: incCoa, debit: 0, credit: interest, description: `Jasa Giro Rekonsiliasi ${ref}` });
        }

        let posted = null;
        if (lines.length > 0) {
            posted = await accountingService.postJournal(conn, {
                reference: `JV/${ref}`,
                date: recDate,
                description: `Penyesuaian Rekonsiliasi Bank ${ref}`,
                sourceType: 'bank_reconciliations',
                sourceId: recId,
                journalType: 'AUTO',
                createdBy: req.user?.id || null,
                lines
            });
            await conn.query(`UPDATE bank_reconciliations SET journal_id = ? WHERE id = ?`, [posted.journalId, recId]);
        }

        await conn.commit();
        res.status(201).json({ success: true, id: recId, reference: ref, journal: posted, message: 'Rekonsiliasi bank berhasil disimpan' });
    } catch (e) {
        await conn.rollback();
        res.status(400).json({ message: e.message });
    } finally {
        conn.release();
    }
};

exports.deleteReconciliation = async (req, res) => {
    const conn = await db.getConnection();
    try {
        await conn.beginTransaction();
        await accountingService.deleteJournalBySource(conn, 'bank_reconciliations', req.params.id);
        await conn.query(`DELETE FROM bank_reconciliations WHERE id = ?`, [req.params.id]);
        await conn.commit();
        res.json({ success: true });
    } catch (e) { await conn.rollback(); res.status(500).json({ message: e.message }); }
    finally { conn.release(); }
};
