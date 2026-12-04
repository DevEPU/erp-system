const db = require('../config/db');

function toNum(v) {
    const n = Number(v || 0);
    return Number.isFinite(n) ? n : 0;
}

function round2(n) {
    return Math.round((toNum(n) + Number.EPSILON) * 100) / 100;
}

function formatDate(d) {
    if (!d) return new Date().toISOString().slice(0, 10);
    if (d instanceof Date) {
        const y = d.getFullYear();
        const m = String(d.getMonth() + 1).padStart(2, '0');
        const day = String(d.getDate()).padStart(2, '0');
        return `${y}-${m}-${day}`;
    }
    return String(d).slice(0, 10);
}

async function resolveCoaId(conn, preferredId, mappingKey, fallbackCode) {
    if (preferredId) {
        const [rows] = await conn.query(
            `SELECT id FROM chart_of_accounts WHERE id = ? AND is_active = 1 LIMIT 1`,
            [preferredId]
        );
        if (rows.length > 0) return Number(rows[0].id);
    }
    if (mappingKey) {
        const [mapRows] = await conn.query(
            `SELECT gm.coa_id FROM gl_account_mappings gm JOIN chart_of_accounts c ON c.id = gm.coa_id WHERE gm.mapping_key = ? AND c.is_active = 1 LIMIT 1`,
            [mappingKey]
        );
        if (mapRows.length > 0 && mapRows[0].coa_id) return Number(mapRows[0].coa_id);
    }
    if (fallbackCode) {
        const [codeRows] = await conn.query(
            `SELECT id FROM chart_of_accounts WHERE code = ? AND is_active = 1 LIMIT 1`,
            [fallbackCode]
        );
        if (codeRows.length > 0) return Number(codeRows[0].id);
    }
    const [anyCoa] = await conn.query(
        `SELECT id FROM chart_of_accounts WHERE is_header = 0 AND is_active = 1 ORDER BY id ASC LIMIT 1`
    );
    return anyCoa.length > 0 ? Number(anyCoa[0].id) : null;
}

async function resolveBankCoaId(conn, bankAccountId, fallbackMappingKey = 'bank_default', fallbackCode = '11110') {
    if (bankAccountId) {
        const [rows] = await conn.query(
            `SELECT id, coa_id, account_type FROM bank_accounts WHERE id = ? LIMIT 1`,
            [bankAccountId]
        );
        if (rows.length > 0 && rows[0].coa_id) {
            return Number(rows[0].coa_id);
        }
        if (rows.length > 0 && rows[0].account_type === 'Cash') {
            return resolveCoaId(conn, null, 'kas_besar', '11102');
        }
    }
    return resolveCoaId(conn, null, fallbackMappingKey, fallbackCode);
}

async function syncBankBalancesByCoaIds(conn, coaIds = []) {
    const cleanIds = [...new Set(coaIds.filter(Boolean).map(Number))];
    if (cleanIds.length === 0) return;

    const [banks] = await conn.query(
        `SELECT b.id, b.coa_id, b.opening_balance,
                COALESCE((SELECT SUM(jl.debit - jl.credit) FROM journal_entry_lines jl WHERE jl.account_id = b.coa_id), 0) AS gl_net
         FROM bank_accounts b
         WHERE b.coa_id IN (${cleanIds.map(() => '?').join(',')})`,
        cleanIds
    );
    for (const b of banks) {
        const balance = round2(toNum(b.opening_balance) + toNum(b.gl_net));
        await conn.query(`UPDATE bank_accounts SET current_balance = ? WHERE id = ?`, [balance, b.id]);
    }
}

async function generateJournalRef(conn, prefix = 'JV', dateStr = null) {
    const d = dateStr ? new Date(dateStr) : new Date();
    const yy = String(d.getFullYear()).slice(-2);
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const like = `${prefix}/${yy}/${mm}/%`;
    const [rows] = await conn.query(
        `SELECT reference FROM journal_entries WHERE reference LIKE ? ORDER BY id DESC LIMIT 1`,
        [like]
    );
    let seq = 1;
    if (rows.length > 0) {
        const parts = String(rows[0].reference).split('/');
        const lastSeq = parseInt(parts[parts.length - 1], 10);
        if (!isNaN(lastSeq)) seq = lastSeq + 1;
    }
    return `${prefix}/${yy}/${mm}/${String(seq).padStart(4, '0')}`;
}

/**
 * Post or idempotently replace a balanced double-entry journal in journal_entries + journal_entry_lines.
 */
async function postJournal(conn, {
    reference,
    date,
    description,
    sourceType,
    sourceId,
    journalType = 'AUTO',
    departmentId = null,
    costCenterId = null,
    createdBy = null,
    lines = []
}) {
    const filteredLines = [];
    for (const l of lines) {
        const debit = round2(l.debit);
        const credit = round2(l.credit);
        if (debit === 0 && credit === 0) continue;
        const accountId = l.account_id ? Number(l.account_id) : null;
        if (!accountId) continue;
        filteredLines.push({
            account_id: accountId,
            debit,
            credit,
            description: l.description || description || '',
            department_id: l.department_id || departmentId || null,
            cost_center_id: l.cost_center_id || costCenterId || null
        });
    }

    if (filteredLines.length === 0) {
        if (sourceType && sourceId) {
            await deleteJournalBySource(conn, sourceType, sourceId);
        }
        return null;
    }

    const totalDebit = round2(filteredLines.reduce((s, l) => s + l.debit, 0));
    const totalCredit = round2(filteredLines.reduce((s, l) => s + l.credit, 0));
    const diff = round2(totalDebit - totalCredit);

    if (Math.abs(diff) > 1.0) {
        throw new Error(`Jurnal tidak seimbang (${sourceType || 'MANUAL'} #${sourceId || '-'}): Total Debit (${totalDebit}) != Total Kredit (${totalCredit})`);
    }
    if (diff !== 0) {
        // Absorb minor floating/tax rounding (< Rp 1) on the last non-zero credit or debit line
        if (diff > 0) {
            const target = filteredLines.find(l => l.credit > 0) || filteredLines[filteredLines.length - 1];
            target.credit = round2(target.credit + diff);
        } else {
            const target = filteredLines.find(l => l.debit > 0) || filteredLines[filteredLines.length - 1];
            target.debit = round2(target.debit + Math.abs(diff));
        }
    }

    const txDate = formatDate(date);
    const finalRef = reference || await generateJournalRef(conn, journalType === 'MANUAL' ? 'GL' : 'JV', txDate);

    let journalId = null;
    let oldCoaIds = [];

    if (sourceType && sourceId) {
        const [existing] = await conn.query(
            `SELECT id FROM journal_entries WHERE source_type = ? AND source_id = ? LIMIT 1`,
            [sourceType, sourceId]
        );
        if (existing.length > 0) {
            journalId = existing[0].id;
            const [oldLines] = await conn.query(`SELECT account_id FROM journal_entry_lines WHERE journal_id = ?`, [journalId]);
            oldCoaIds = oldLines.map(r => r.account_id);
            await conn.query(
                `UPDATE journal_entries
                 SET reference = ?, date = ?, description = ?, journal_type = ?, department_id = ?, cost_center_id = ?, status = 'Posted', posted_at = NOW(), updated_at = NOW()
                 WHERE id = ?`,
                [finalRef, txDate, description || '', journalType, departmentId || null, costCenterId || null, journalId]
            );
            await conn.query(`DELETE FROM journal_entry_lines WHERE journal_id = ?`, [journalId]);
        }
    }

    if (!journalId) {
        const [ins] = await conn.query(
            `INSERT INTO journal_entries (reference, date, description, source_type, source_id, journal_type, department_id, cost_center_id, status, created_by, posted_at, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'Posted', ?, NOW(), NOW(), NOW())`,
            [finalRef, txDate, description || '', sourceType || 'manual', sourceId || null, journalType, departmentId || null, costCenterId || null, createdBy || null]
        );
        journalId = ins.insertId;
    }

    for (const l of filteredLines) {
        await conn.query(
            `INSERT INTO journal_entry_lines (journal_id, account_id, debit, credit, description, department_id, cost_center_id, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, NOW(), NOW())`,
            [journalId, l.account_id, l.debit, l.credit, l.description, l.department_id, l.cost_center_id]
        );
    }

    const touchedCoa = [...oldCoaIds, ...filteredLines.map(l => l.account_id)];
    await syncBankBalancesByCoaIds(conn, touchedCoa);

    return {
        journalId,
        reference: finalRef,
        totalDebit: round2(filteredLines.reduce((s, l) => s + l.debit, 0)),
        totalCredit: round2(filteredLines.reduce((s, l) => s + l.credit, 0))
    };
}

async function deleteJournalBySource(conn, sourceType, sourceId) {
    if (!sourceType || !sourceId) return;
    const [existing] = await conn.query(
        `SELECT id FROM journal_entries WHERE source_type = ? AND source_id = ?`,
        [sourceType, sourceId]
    );
    if (existing.length === 0) return;

    const ids = existing.map(r => r.id);
    const [oldLines] = await conn.query(
        `SELECT account_id FROM journal_entry_lines WHERE journal_id IN (${ids.map(() => '?').join(',')})`,
        ids
    );
    await conn.query(`DELETE FROM journal_entries WHERE id IN (${ids.map(() => '?').join(',')})`, ids);
    await syncBankBalancesByCoaIds(conn, oldLines.map(r => r.account_id));
}

function signedDelta(normalBalance, debit, credit) {
    return normalBalance === 'Credit' ? toNum(credit) - toNum(debit) : toNum(debit) - toNum(credit);
}

/**
 * Buku Besar (General Ledger Ledger View) with Opening Balance + Running Balance
 */
async function getGeneralLedger(conn, { accountId, startDate, endDate, departmentId, costCenterId }) {
    if (!accountId) throw new Error('account_id wajib dipilih');
    const [accRows] = await conn.query(`SELECT * FROM chart_of_accounts WHERE id = ? LIMIT 1`, [accountId]);
    if (accRows.length === 0) throw new Error('Akun GL tidak ditemukan');
    const account = accRows[0];

    const openingDateWhere = startDate ? `AND je.date < ?` : `AND 1=0`;
    const openingParams = startDate ? [accountId, startDate] : [accountId];
    const [openMut] = await conn.query(
        `SELECT COALESCE(SUM(jl.debit), 0) AS sum_debit, COALESCE(SUM(jl.credit), 0) AS sum_credit
         FROM journal_entry_lines jl
         JOIN journal_entries je ON jl.journal_id = je.id
         WHERE jl.account_id = ? AND je.status = 'Posted' ${openingDateWhere}`,
        openingParams
    );

    const openingBalance = round2(
        toNum(account.opening_balance) +
        signedDelta(account.normal_balance, openMut[0].sum_debit, openMut[0].sum_credit)
    );

    let where = `jl.account_id = ? AND je.status = 'Posted'`;
    const params = [accountId];
    if (startDate) { where += ` AND je.date >= ?`; params.push(startDate); }
    if (endDate) { where += ` AND je.date <= ?`; params.push(endDate); }
    if (departmentId) { where += ` AND COALESCE(jl.department_id, je.department_id) = ?`; params.push(departmentId); }
    if (costCenterId) { where += ` AND COALESCE(jl.cost_center_id, je.cost_center_id) = ?`; params.push(costCenterId); }

    const [rows] = await conn.query(
        `SELECT jl.id, je.id AS journal_id, je.reference, DATE_FORMAT(je.date, '%Y-%m-%d') AS date,
                je.source_type, je.source_id, je.journal_type, je.description AS header_description,
                jl.description AS line_description, jl.debit, jl.credit,
                d.department_name, cc.name AS cost_center_name
         FROM journal_entry_lines jl
         JOIN journal_entries je ON jl.journal_id = je.id
         LEFT JOIN departments d ON COALESCE(jl.department_id, je.department_id) = d.id
         LEFT JOIN cost_centers cc ON COALESCE(jl.cost_center_id, je.cost_center_id) = cc.id
         WHERE ${where}
         ORDER BY je.date ASC, je.id ASC, jl.id ASC`,
        params
    );

    let running = openingBalance;
    let totalDebit = 0;
    let totalCredit = 0;
    const movements = rows.map(r => {
        const debit = toNum(r.debit);
        const credit = toNum(r.credit);
        totalDebit += debit;
        totalCredit += credit;
        running = round2(running + signedDelta(account.normal_balance, debit, credit));
        return {
            ...r,
            debit,
            credit,
            running_balance: running
        };
    });

    return {
        account,
        opening_balance: openingBalance,
        total_debit: round2(totalDebit),
        total_credit: round2(totalCredit),
        closing_balance: running,
        movements
    };
}

/**
 * Neraca Saldo (Trial Balance)
 */
async function getTrialBalance(conn, { startDate, endDate, includeZero = false }) {
    const [accounts] = await conn.query(
        `SELECT c.id, c.code, c.name, c.type, c.report_group, c.normal_balance, c.opening_balance, cat.name AS category_name
         FROM chart_of_accounts c
         LEFT JOIN gl_categories cat ON c.category_id = cat.id
         WHERE c.is_header = 0 AND c.is_active = 1
         ORDER BY c.code ASC`
    );

    const openWhere = startDate ? `AND je.date < ?` : `AND 1=0`;
    const openParams = startDate ? [startDate] : [];
    const [openRows] = await conn.query(
        `SELECT jl.account_id, COALESCE(SUM(jl.debit), 0) AS sum_debit, COALESCE(SUM(jl.credit), 0) AS sum_credit
         FROM journal_entry_lines jl
         JOIN journal_entries je ON jl.journal_id = je.id
         WHERE je.status = 'Posted' ${openWhere}
         GROUP BY jl.account_id`,
        openParams
    );
    const openMap = new Map(openRows.map(r => [Number(r.account_id), r]));

    let mutWhere = `je.status = 'Posted'`;
    const mutParams = [];
    if (startDate) { mutWhere += ` AND je.date >= ?`; mutParams.push(startDate); }
    if (endDate) { mutWhere += ` AND je.date <= ?`; mutParams.push(endDate); }
    const [mutRows] = await conn.query(
        `SELECT jl.account_id, COALESCE(SUM(jl.debit), 0) AS sum_debit, COALESCE(SUM(jl.credit), 0) AS sum_credit
         FROM journal_entry_lines jl
         JOIN journal_entries je ON jl.journal_id = je.id
         WHERE ${mutWhere}
         GROUP BY jl.account_id`,
        mutParams
    );
    const mutMap = new Map(mutRows.map(r => [Number(r.account_id), r]));

    const items = [];
    let grandOpenDebit = 0, grandOpenCredit = 0, grandMutDebit = 0, grandMutCredit = 0, grandEndDebit = 0, grandEndCredit = 0;

    for (const acc of accounts) {
        const op = openMap.get(Number(acc.id)) || { sum_debit: 0, sum_credit: 0 };
        const mt = mutMap.get(Number(acc.id)) || { sum_debit: 0, sum_credit: 0 };

        const openingNet = round2(toNum(acc.opening_balance) + signedDelta(acc.normal_balance, op.sum_debit, op.sum_credit));
        const openDebit = acc.normal_balance === 'Debit' ? Math.max(0, openingNet) : Math.max(0, -openingNet);
        const openCredit = acc.normal_balance === 'Credit' ? Math.max(0, openingNet) : Math.max(0, -openingNet);

        const mutDebit = round2(mt.sum_debit);
        const mutCredit = round2(mt.sum_credit);

        const endNetSigned = round2((openDebit - openCredit) + (mutDebit - mutCredit));
        const endDebit = endNetSigned >= 0 ? endNetSigned : 0;
        const endCredit = endNetSigned < 0 ? Math.abs(endNetSigned) : 0;

        if (!includeZero && openDebit === 0 && openCredit === 0 && mutDebit === 0 && mutCredit === 0) {
            continue;
        }

        grandOpenDebit = round2(grandOpenDebit + openDebit);
        grandOpenCredit = round2(grandOpenCredit + openCredit);
        grandMutDebit = round2(grandMutDebit + mutDebit);
        grandMutCredit = round2(grandMutCredit + mutCredit);
        grandEndDebit = round2(grandEndDebit + endDebit);
        grandEndCredit = round2(grandEndCredit + endCredit);

        items.push({
            id: acc.id,
            code: acc.code,
            name: acc.name,
            type: acc.type,
            report_group: acc.report_group,
            category_name: acc.category_name,
            normal_balance: acc.normal_balance,
            opening_debit: openDebit,
            opening_credit: openCredit,
            mutation_debit: mutDebit,
            mutation_credit: mutCredit,
            ending_debit: endDebit,
            ending_credit: endCredit
        });
    }

    return {
        items,
        totals: {
            opening_debit: grandOpenDebit,
            opening_credit: grandOpenCredit,
            mutation_debit: grandMutDebit,
            mutation_credit: grandMutCredit,
            ending_debit: grandEndDebit,
            ending_credit: grandEndCredit,
            is_balanced: Math.abs(grandEndDebit - grandEndCredit) < 0.01
        }
    };
}

/**
 * Laporan Laba Rugi (Income Statement / Profit & Loss)
 */
async function getProfitAndLoss(conn, { startDate, endDate, departmentId, costCenterId }) {
    let where = `je.status = 'Posted'`;
    const params = [];
    if (startDate) { where += ` AND je.date >= ?`; params.push(startDate); }
    if (endDate) { where += ` AND je.date <= ?`; params.push(endDate); }
    if (departmentId) { where += ` AND COALESCE(jl.department_id, je.department_id) = ?`; params.push(departmentId); }
    if (costCenterId) { where += ` AND COALESCE(jl.cost_center_id, je.cost_center_id) = ?`; params.push(costCenterId); }

    const [rows] = await conn.query(
        `SELECT c.id, c.code, c.name, c.type, c.report_group, c.normal_balance,
                COALESCE(SUM(jl.debit), 0) AS total_debit,
                COALESCE(SUM(jl.credit), 0) AS total_credit
         FROM chart_of_accounts c
         LEFT JOIN journal_entry_lines jl ON jl.account_id = c.id
         LEFT JOIN journal_entries je ON jl.journal_id = je.id AND ${where}
         WHERE c.is_header = 0 AND c.is_active = 1
           AND (c.report_group IN ('REVENUE','COGS','EXPENSE','OTHER_INCOME','OTHER_EXPENSE')
                OR c.type IN ('Revenue','COGS','Expense'))
         GROUP BY c.id
         ORDER BY c.code ASC`,
        params
    );

    const revenue = [];
    const cogs = [];
    const operating_expenses = [];
    const other_income = [];
    const other_expenses = [];

    for (const r of rows) {
        const rg = (r.report_group || '').toUpperCase();
        const tp = (r.type || '').toUpperCase();
        const sumD = toNum(r.total_debit);
        const sumC = toNum(r.total_credit);
        if (sumD === 0 && sumC === 0) continue;

        if (rg === 'REVENUE' || (tp === 'REVENUE' && rg !== 'OTHER_INCOME')) {
            // Revenue credit adds to income; contra-revenue (e.g. Retur Penjualan) debit reduces it
            const amount = round2(sumC - sumD);
            revenue.push({ ...r, amount });
        } else if (rg === 'OTHER_INCOME') {
            const amount = round2(sumC - sumD);
            other_income.push({ ...r, amount });
        } else if (rg === 'COGS' || tp === 'COGS') {
            const amount = round2(sumD - sumC);
            cogs.push({ ...r, amount });
        } else if (rg === 'OTHER_EXPENSE') {
            const amount = round2(sumD - sumC);
            other_expenses.push({ ...r, amount });
        } else {
            const amount = round2(sumD - sumC);
            operating_expenses.push({ ...r, amount });
        }
    }

    const totalRevenue = round2(revenue.reduce((s, r) => s + r.amount, 0));
    const totalCogs = round2(cogs.reduce((s, r) => s + r.amount, 0));
    const grossProfit = round2(totalRevenue - totalCogs);
    const totalOperatingExpenses = round2(operating_expenses.reduce((s, r) => s + r.amount, 0));
    const operatingProfit = round2(grossProfit - totalOperatingExpenses);
    const totalOtherIncome = round2(other_income.reduce((s, r) => s + r.amount, 0));
    const totalOtherExpenses = round2(other_expenses.reduce((s, r) => s + r.amount, 0));
    const netOther = round2(totalOtherIncome - totalOtherExpenses);
    const netIncome = round2(operatingProfit + netOther);

    return {
        period: { start_date: startDate || null, end_date: endDate || null },
        sections: { revenue, cogs, operating_expenses, other_income, other_expenses },
        summary: {
            total_revenue: totalRevenue,
            total_cogs: totalCogs,
            gross_profit: grossProfit,
            gross_margin_pct: totalRevenue ? round2((grossProfit / totalRevenue) * 100) : 0,
            total_operating_expenses: totalOperatingExpenses,
            operating_profit: operatingProfit,
            total_other_income: totalOtherIncome,
            total_other_expenses: totalOtherExpenses,
            net_other: netOther,
            net_income: netIncome,
            net_margin_pct: totalRevenue ? round2((netIncome / totalRevenue) * 100) : 0
        }
    };
}

/**
 * Neraca (Balance Sheet)
 */
async function getBalanceSheet(conn, { asOfDate }) {
    const dateCond = asOfDate ? `AND je.date <= ?` : ``;
    const params = asOfDate ? [asOfDate] : [];

    const [rows] = await conn.query(
        `SELECT c.id, c.code, c.name, c.type, c.report_group, c.normal_balance, c.opening_balance, cat.name AS category_name,
                COALESCE(SUM(jl.debit), 0) AS total_debit,
                COALESCE(SUM(jl.credit), 0) AS total_credit
         FROM chart_of_accounts c
         LEFT JOIN gl_categories cat ON c.category_id = cat.id
         LEFT JOIN journal_entry_lines jl ON jl.account_id = c.id
         LEFT JOIN journal_entries je ON jl.journal_id = je.id AND je.status = 'Posted' ${dateCond}
         WHERE c.is_header = 0 AND c.is_active = 1
         GROUP BY c.id
         ORDER BY c.code ASC`,
        params
    );

    const assets = [];
    const liabilities = [];
    const equity = [];
    let currentEarnings = 0;

    for (const r of rows) {
        const rg = (r.report_group || '').toUpperCase();
        const tp = (r.type || '').toUpperCase();
        const sumD = toNum(r.total_debit);
        const sumC = toNum(r.total_credit);
        const open = toNum(r.opening_balance);

        if (rg === 'ASSET' || tp === 'ASSET') {
            // Asset uses Debit-normal balance by default; contra-asset (Credit) reduces Asset
            const amount = r.normal_balance === 'Credit'
                ? -round2(open + (sumC - sumD))
                : round2(open + (sumD - sumC));
            if (amount !== 0 || sumD !== 0 || sumC !== 0) assets.push({ ...r, amount });
        } else if (rg === 'LIABILITY' || tp === 'LIABILITY') {
            const amount = round2(open + (sumC - sumD));
            if (amount !== 0 || sumD !== 0 || sumC !== 0) liabilities.push({ ...r, amount });
        } else if (rg === 'EQUITY' || tp === 'EQUITY') {
            const amount = round2(open + (sumC - sumD));
            if (amount !== 0 || sumD !== 0 || sumC !== 0) equity.push({ ...r, amount });
        } else {
            // Accumulate P&L accounts up to asOfDate into Laba/Rugi Berjalan
            currentEarnings = round2(currentEarnings + (sumC - sumD));
        }
    }

    if (currentEarnings !== 0) {
        equity.push({
            id: 0,
            code: '39999',
            name: 'Laba / (Rugi) Periode Berjalan',
            type: 'Equity',
            report_group: 'EQUITY',
            amount: currentEarnings
        });
    }

    const totalAssets = round2(assets.reduce((s, r) => s + r.amount, 0));
    const totalLiabilities = round2(liabilities.reduce((s, r) => s + r.amount, 0));
    const totalEquity = round2(equity.reduce((s, r) => s + r.amount, 0));
    const totalLiabAndEquity = round2(totalLiabilities + totalEquity);

    return {
        as_of_date: asOfDate || formatDate(new Date()),
        sections: { assets, liabilities, equity },
        summary: {
            total_assets: totalAssets,
            total_liabilities: totalLiabilities,
            total_equity: totalEquity,
            current_earnings: currentEarnings,
            total_liabilities_and_equity: totalLiabAndEquity,
            is_balanced: Math.abs(totalAssets - totalLiabAndEquity) < 0.01
        }
    };
}

/**
 * Laporan Arus Kas (Cash Flow Summary from Cash & Bank COA movements)
 */
async function getCashFlow(conn, { startDate, endDate }) {
    const [cashAccounts] = await conn.query(
        `SELECT id, code, name, opening_balance FROM chart_of_accounts
         WHERE is_header = 0 AND is_active = 1 AND (code LIKE '111%' OR name LIKE '%Kas%' OR name LIKE '%Bank%')`
    );
    const cashIds = cashAccounts.map(c => Number(c.id));
    if (cashIds.length === 0) {
        return { opening_cash: 0, operating: [], investing: [], financing: [], net_change: 0, ending_cash: 0 };
    }

    const placeholders = cashIds.map(() => '?').join(',');
    const openWhere = startDate ? `AND je.date < ?` : `AND 1=0`;
    const [openMut] = await conn.query(
        `SELECT COALESCE(SUM(jl.debit - jl.credit), 0) AS net
         FROM journal_entry_lines jl JOIN journal_entries je ON jl.journal_id = je.id
         WHERE jl.account_id IN (${placeholders}) AND je.status = 'Posted' ${openWhere}`,
        startDate ? [...cashIds, startDate] : cashIds
    );
    const baseOpen = cashAccounts.reduce((s, c) => s + toNum(c.opening_balance), 0);
    const openingCash = round2(baseOpen + toNum(openMut[0].net));

    let where = `jl.account_id IN (${placeholders}) AND je.status = 'Posted'`;
    const params = [...cashIds];
    if (startDate) { where += ` AND je.date >= ?`; params.push(startDate); }
    if (endDate) { where += ` AND je.date <= ?`; params.push(endDate); }

    const [cashMoves] = await conn.query(
        `SELECT je.id AS journal_id, je.reference, DATE_FORMAT(je.date, '%Y-%m-%d') AS date, je.source_type,
                je.description, (jl.debit - jl.credit) AS cash_delta, c.name AS cash_account
         FROM journal_entry_lines jl
         JOIN journal_entries je ON jl.journal_id = je.id
         JOIN chart_of_accounts c ON jl.account_id = c.id
         WHERE ${where}
         ORDER BY je.date ASC, je.id ASC`,
        params
    );

    const operating = [];
    const investing = [];
    const financing = [];

    for (const m of cashMoves) {
        const delta = round2(m.cash_delta);
        if (delta === 0) continue;
        const st = (m.source_type || '').toLowerCase();
        if (st.includes('asset') || st.includes('fixed')) {
            investing.push({ ...m, amount: delta });
        } else if (st.includes('equity') || st.includes('modal') || st.includes('loan')) {
            financing.push({ ...m, amount: delta });
        } else if (st !== 'cash_transfer') {
            operating.push({ ...m, amount: delta });
        }
    }

    const netOperating = round2(operating.reduce((s, r) => s + r.amount, 0));
    const netInvesting = round2(investing.reduce((s, r) => s + r.amount, 0));
    const netFinancing = round2(financing.reduce((s, r) => s + r.amount, 0));
    const netChange = round2(netOperating + netInvesting + netFinancing);
    const endingCash = round2(openingCash + netChange);

    return {
        period: { start_date: startDate || null, end_date: endDate || null },
        opening_cash: openingCash,
        operating,
        investing,
        financing,
        summary: {
            net_operating: netOperating,
            net_investing: netInvesting,
            net_financing: netFinancing,
            net_change: netChange,
            ending_cash: endingCash
        }
    };
}

/**
 * Compute Financial Ratios based on financial_ratios formulas and live P&L + Balance Sheet
 */
async function getFinancialRatiosReport(conn, { startDate, endDate }) {
    const [ratioDefs] = await conn.query(`SELECT * FROM financial_ratios WHERE is_active = 1 ORDER BY id ASC`);
    const pnl = await getProfitAndLoss(conn, { startDate, endDate });
    const bs = await getBalanceSheet(conn, { asOfDate: endDate });

    const currentAssets = bs.sections.assets
        .filter(a => String(a.code || '').startsWith('11'))
        .reduce((s, a) => s + a.amount, 0);
    const currentLiabilities = bs.sections.liabilities
        .filter(a => String(a.code || '').startsWith('21'))
        .reduce((s, a) => s + a.amount, 0);

    const metrics = {
        NET_REVENUE: pnl.summary.total_revenue,
        GROSS_PROFIT: pnl.summary.gross_profit,
        NET_INCOME: pnl.summary.net_income,
        OPERATING_EXPENSE: pnl.summary.total_operating_expenses,
        COGS: pnl.summary.total_cogs,
        CURRENT_ASSETS: round2(currentAssets),
        TOTAL_ASSETS: bs.summary.total_assets,
        CURRENT_LIABILITIES: round2(currentLiabilities),
        TOTAL_LIABILITIES: bs.summary.total_liabilities,
        TOTAL_EQUITY: bs.summary.total_equity
    };

    const computed = ratioDefs.map(r => {
        const num = toNum(metrics[r.numerator_type]);
        const den = toNum(metrics[r.denominator_type]);
        const actual = den !== 0 ? round2((num / den) * toNum(r.multiplier || 1)) : 0;
        return {
            ...r,
            numerator_value: num,
            denominator_value: den,
            actual_value: actual
        };
    });

    return { metrics, ratios: computed };
}

module.exports = {
    toNum,
    round2,
    formatDate,
    resolveCoaId,
    resolveBankCoaId,
    syncBankBalancesByCoaIds,
    generateJournalRef,
    postJournal,
    deleteJournalBySource,
    getGeneralLedger,
    getTrialBalance,
    getProfitAndLoss,
    getBalanceSheet,
    getCashFlow,
    getFinancialRatiosReport
};
