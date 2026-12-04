const db = require('../config/db');
const accountingService = require('../services/accountingService');

const serialize = (data) => JSON.parse(JSON.stringify(data, (key, value) =>
    typeof value === 'bigint' ? value.toString() : value
));

exports.getBankAccounts = async (req, res) => {
    try {
        const [rows] = await db.execute(`
            SELECT b.*, c.code as currency_code, c.currency_name,
                   coa.code as coa_code, coa.name as coa_name,
                   COALESCE((SELECT SUM(jl.debit - jl.credit) FROM journal_entry_lines jl JOIN journal_entries je ON jl.journal_id = je.id WHERE jl.account_id = b.coa_id AND je.status = 'Posted'), 0) as gl_mutation
            FROM bank_accounts b
            LEFT JOIN currencies c ON b.currency_id = c.id
            LEFT JOIN chart_of_accounts coa ON b.coa_id = coa.id
            ORDER BY b.id DESC
        `);
        const enriched = rows.map(r => ({
            ...r,
            live_balance: accountingService.round2(accountingService.toNum(r.opening_balance) + accountingService.toNum(r.gl_mutation))
        }));
        return res.json({ success: true, data: serialize(enriched) });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
};

exports.createBankAccount = async (req, res) => {
    const { code, name, address, phone, note, account_number, status, currency_id, account_type, coa_id, opening_balance } = req.body;
    try {
        const resolvedCoa = coa_id || await accountingService.resolveCoaId(db, null, account_type === 'Cash' ? 'kas_besar' : 'bank_default', account_type === 'Cash' ? '11102' : '11110');
        const openBal = accountingService.round2(opening_balance || 0);
        const [result] = await db.execute(
            'INSERT INTO bank_accounts (code, name, address, phone, note, account_number, status, currency_id, account_type, coa_id, opening_balance, current_balance) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
            [code, name, address || null, phone || null, note || null, account_number || '-', status || 'Active', currency_id || 1, account_type || 'Bank', resolvedCoa, openBal, openBal]
        );
        await accountingService.syncBankBalancesByCoaIds(db, [resolvedCoa]);
        return res.status(201).json({ success: true, message: 'Bank Account created', id: result.insertId });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
};

exports.updateBankAccount = async (req, res) => {
    const { id } = req.params;
    const { code, name, address, phone, note, account_number, status, currency_id, account_type, coa_id, opening_balance } = req.body;
    try {
        const [existing] = await db.execute('SELECT coa_id, opening_balance FROM bank_accounts WHERE id = ?', [id]);
        const finalCoa = coa_id !== undefined ? (coa_id || null) : existing[0]?.coa_id;
        const finalOpen = opening_balance !== undefined ? accountingService.round2(opening_balance) : existing[0]?.opening_balance || 0;
        await db.execute(
            'UPDATE bank_accounts SET code = ?, name = ?, address = ?, phone = ?, note = ?, account_number = ?, status = ?, currency_id = ?, account_type = ?, coa_id = ?, opening_balance = ? WHERE id = ?',
            [code, name, address || null, phone || null, note || null, account_number || '-', status, currency_id || 1, account_type, finalCoa, finalOpen, id]
        );
        await accountingService.syncBankBalancesByCoaIds(db, [finalCoa]);
        return res.json({ success: true, message: 'Bank Account updated' });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
};

exports.deleteBankAccount = async (req, res) => {
    const { id } = req.params;
    try {
        await db.execute('DELETE FROM bank_accounts WHERE id = ?', [id]);
        return res.json({ success: true, message: 'Bank Account deleted' });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
};
