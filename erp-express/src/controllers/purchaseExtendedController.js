const db = require('../config/db');
const accountingService = require('../services/accountingService');
const stockService = require('../services/stockService');

const serialize = (data) => JSON.parse(JSON.stringify(data, (k, v) => (typeof v === 'bigint' ? v.toString() : v)));

function safeJson(str, fallback) {
    try { return str ? JSON.parse(str) : fallback; } catch { return fallback; }
}

// ═══════════════════════════════════════════════════════════════════════════
// 1. BIAYA IMPOR (/import-expenses)
// ═══════════════════════════════════════════════════════════════════════════
exports.getImportExpenses = async (req, res) => {
    try {
        const { search = '', page = 1, limit = 15 } = req.query;
        const offset = (parseInt(page, 10) - 1) * parseInt(limit, 10);
        let where = `WHERE 1=1`;
        const params = [];
        if (search) {
            where += ` AND (ie.no_transaksi LIKE ? OR ie.no_faktur_supplier LIKE ? OR ie.keterangan LIKE ?)`;
            params.push(`%${search}%`, `%${search}%`, `%${search}%`);
        }
        const [cnt] = await db.query(`SELECT COUNT(*) AS cnt FROM import_expenses ie ${where}`, params);
        const [rows] = await db.query(`
            SELECT ie.*, DATE_FORMAT(ie.date, '%Y-%m-%d') AS date_str, je.reference AS journal_reference
            FROM import_expenses ie
            LEFT JOIN journal_entries je ON ie.journal_id = je.id
            ${where}
            ORDER BY ie.id DESC LIMIT ? OFFSET ?
        `, [...params, parseInt(limit, 10), offset]);

        const data = rows.map(r => ({
            ...r,
            payables: safeJson(r.payables_json, []),
            banks: safeJson(r.banks_json, [])
        }));
        res.json({ success: true, data: serialize(data), total: cnt[0].cnt, current_page: parseInt(page, 10), last_page: Math.max(1, Math.ceil(cnt[0].cnt / parseInt(limit, 10))) });
    } catch (e) { res.status(500).json({ message: e.message }); }
};

exports.createImportExpense = async (req, res) => {
    const conn = await db.getConnection();
    try {
        await conn.beginTransaction();
        const {
            no_transaksi, departemen, department_id, no_faktur_supplier, date,
            jurnal, syarat_bayar, tgl_jatuh_tempo, emi_faktur, keterangan,
            payables = [], banks = []
        } = req.body;

        const txDate = accountingService.formatDate(date);
        const ref = no_transaksi || `BI-${txDate.slice(2, 4)}/${String(Date.now()).slice(-6)}`;

        const totalPayables = accountingService.round2(payables.reduce((s, r) => s + accountingService.toNum(r.nominal_idr || (accountingService.toNum(r.biaya_import) + accountingService.toNum(r.biaya_lain)) * (accountingService.toNum(r.kurs) || 1)), 0));
        const totalBanks = accountingService.round2(banks.reduce((s, r) => s + accountingService.toNum(r.nominal_idr || (accountingService.toNum(r.biaya_import) + accountingService.toNum(r.biaya_lain)) * (accountingService.toNum(r.kurs) || 1)), 0));
        const totalAmount = totalPayables + totalBanks;
        if (totalAmount <= 0) throw new Error('Total Biaya Impor harus lebih dari 0');

        const [ins] = await conn.query(
            `INSERT INTO import_expenses (no_transaksi, departemen, department_id, no_faktur_supplier, date, total_amount, status, jurnal, syarat_bayar, tgl_jatuh_tempo, emi_faktur, keterangan, payables_json, banks_json, created_by)
             VALUES (?, ?, ?, ?, ?, ?, 'Posted', ?, ?, ?, ?, ?, ?, ?, ?)`,
            [ref, departemen || 'Accountant', department_id || null, no_faktur_supplier || null, txDate, totalAmount, jurnal || 'JURNAL IMPORT', syarat_bayar || null, tgl_jatuh_tempo || null, emi_faktur || null, keterangan || null, JSON.stringify(payables), JSON.stringify(banks), req.user?.id || null]
        );
        const expId = ins.insertId;

        const impCoa = await accountingService.resolveCoaId(conn, null, 'biaya_impor', '11520');
        const apCoa = await accountingService.resolveCoaId(conn, null, 'hutang_dagang', '21100');
        const lines = [
            { account_id: impCoa, debit: totalAmount, credit: 0, description: `Biaya Impor ${ref} (${no_faktur_supplier || '-'})` }
        ];
        if (totalPayables > 0) {
            lines.push({ account_id: apCoa, debit: 0, credit: totalPayables, description: `Hutang Biaya Impor ${ref}` });
        }
        for (const b of banks) {
            const bAmt = accountingService.round2(accountingService.toNum(b.nominal_idr || (accountingService.toNum(b.biaya_import) + accountingService.toNum(b.biaya_lain)) * (accountingService.toNum(b.kurs) || 1)));
            if (bAmt <= 0) continue;
            const bankCoa = await accountingService.resolveBankCoaId(conn, b.bank_id, 'bank_default', '11110');
            lines.push({ account_id: bankCoa, debit: 0, credit: bAmt, description: `Pembayaran Biaya Impor ${ref} - ${b.kas_bank || 'Kas/Bank'}` });
        }

        const posted = await accountingService.postJournal(conn, {
            reference: `JV/${ref}`,
            date: txDate,
            description: `Biaya Impor V.2 ${ref} - ${keterangan || no_faktur_supplier || ''}`,
            sourceType: 'import_expenses',
            sourceId: expId,
            journalType: 'AUTO',
            departmentId: department_id || null,
            createdBy: req.user?.id || null,
            lines
        });
        await conn.query(`UPDATE import_expenses SET journal_id = ? WHERE id = ?`, [posted?.journalId || null, expId]);

        await conn.commit();
        res.status(201).json({ success: true, id: expId, no_transaksi: ref, journal: posted });
    } catch (e) { await conn.rollback(); res.status(400).json({ message: e.message }); }
    finally { conn.release(); }
};

exports.deleteImportExpense = async (req, res) => {
    const conn = await db.getConnection();
    try {
        await conn.beginTransaction();
        await accountingService.deleteJournalBySource(conn, 'import_expenses', req.params.id);
        await conn.query(`DELETE FROM import_expenses WHERE id = ?`, [req.params.id]);
        await conn.commit();
        res.json({ success: true });
    } catch (e) { await conn.rollback(); res.status(500).json({ message: e.message }); }
    finally { conn.release(); }
};

// ═══════════════════════════════════════════════════════════════════════════
// 2. PENGAJUAN PEMBAYARAN (/ap-payment-requests)
// ═══════════════════════════════════════════════════════════════════════════
exports.getPaymentRequests = async (req, res) => {
    try {
        const { search = '', status, page = 1, limit = 15 } = req.query;
        const offset = (parseInt(page, 10) - 1) * parseInt(limit, 10);
        let where = `WHERE 1=1`;
        const params = [];
        if (search) {
            where += ` AND (r.reference LIKE ? OR s.supplier_name LIKE ? OR r.note LIKE ?)`;
            params.push(`%${search}%`, `%${search}%`, `%${search}%`);
        }
        if (status && status !== 'all') { where += ` AND r.status = ?`; params.push(status); }
        const [cnt] = await db.query(`SELECT COUNT(*) AS cnt FROM ap_payment_requests r LEFT JOIN suppliers s ON r.supplier_id = s.id ${where}`, params);
        const [rows] = await db.query(`
            SELECT r.*, DATE_FORMAT(r.request_date, '%Y-%m-%d') AS request_date_str, DATE_FORMAT(r.due_date, '%Y-%m-%d') AS due_date_str,
                   s.supplier_name, d.department_name, pi.reference AS invoice_reference, b.name AS bank_name
            FROM ap_payment_requests r
            LEFT JOIN suppliers s ON r.supplier_id = s.id
            LEFT JOIN departments d ON r.department_id = d.id
            LEFT JOIN purchase_invoices pi ON r.purchase_invoice_id = pi.id
            LEFT JOIN bank_accounts b ON r.bank_account_id = b.id
            ${where}
            ORDER BY r.id DESC LIMIT ? OFFSET ?
        `, [...params, parseInt(limit, 10), offset]);
        res.json({ success: true, data: serialize(rows), total: cnt[0].cnt, current_page: parseInt(page, 10), last_page: Math.max(1, Math.ceil(cnt[0].cnt / parseInt(limit, 10))) });
    } catch (e) { res.status(500).json({ message: e.message }); }
};

exports.createPaymentRequest = async (req, res) => {
    try {
        const { reference, request_date, due_date, supplier_id, department_id, purchase_invoice_id, bank_account_id, total_amount, status, note, items } = req.body;
        const reqDate = accountingService.formatDate(request_date);
        const ref = reference || `REQ-AP/${reqDate.slice(2, 4)}/${reqDate.slice(5, 7)}/${String(Date.now()).slice(-4)}`;
        const [ins] = await db.query(
            `INSERT INTO ap_payment_requests (reference, request_date, due_date, supplier_id, department_id, purchase_invoice_id, bank_account_id, total_amount, status, note, items_json, created_by)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [ref, reqDate, due_date || null, supplier_id || null, department_id || null, purchase_invoice_id || null, bank_account_id || null, accountingService.round2(total_amount), status || 'Pending', note || null, items ? JSON.stringify(items) : null, req.user?.id || null]
        );
        res.status(201).json({ success: true, id: ins.insertId, reference: ref });
    } catch (e) { res.status(400).json({ message: e.message }); }
};

exports.updatePaymentRequestStatus = async (req, res) => {
    try {
        const { status } = req.body;
        await db.query(
            `UPDATE ap_payment_requests SET status = ?, approved_by = CASE WHEN ? IN ('Approved','Paid') THEN ? ELSE approved_by END, updated_at = NOW() WHERE id = ?`,
            [status, status, req.user?.id || null, req.params.id]
        );
        res.json({ success: true });
    } catch (e) { res.status(500).json({ message: e.message }); }
};

exports.deletePaymentRequest = async (req, res) => {
    try {
        await db.query(`DELETE FROM ap_payment_requests WHERE id = ?`, [req.params.id]);
        res.json({ success: true });
    } catch (e) { res.status(500).json({ message: e.message }); }
};

// ═══════════════════════════════════════════════════════════════════════════
// 3. RETUR PEMBELIAN & RETUR PB (/purchase-returns)
// ═══════════════════════════════════════════════════════════════════════════
exports.getPurchaseReturns = async (req, res) => {
    try {
        const { search = '', return_type, page = 1, limit = 15 } = req.query;
        const offset = (parseInt(page, 10) - 1) * parseInt(limit, 10);
        let where = `WHERE 1=1`;
        const params = [];
        if (search) {
            where += ` AND (pr.reference LIKE ? OR pr.supplier_name LIKE ? OR pr.note LIKE ?)`;
            params.push(`%${search}%`, `%${search}%`, `%${search}%`);
        }
        if (return_type && return_type !== 'all') {
            where += ` AND pr.return_type = ?`;
            params.push(return_type);
        }
        const [cnt] = await db.query(`SELECT COUNT(*) AS cnt FROM purchase_returns pr ${where}`, params);
        const [rows] = await db.query(`
            SELECT pr.*, DATE_FORMAT(pr.date, '%Y-%m-%d') AS date_str, je.reference AS journal_reference,
                   pi.reference AS invoice_reference, gr.reference AS gr_reference
            FROM purchase_returns pr
            LEFT JOIN journal_entries je ON pr.journal_id = je.id
            LEFT JOIN purchase_invoices pi ON pr.invoice_id = pi.id
            LEFT JOIN goods_receipts gr ON pr.gr_id = gr.id
            ${where}
            ORDER BY pr.id DESC LIMIT ? OFFSET ?
        `, [...params, parseInt(limit, 10), offset]);
        res.json({ success: true, data: serialize(rows.map(r => ({ ...r, items: safeJson(r.items_json, []) }))), total: cnt[0].cnt, current_page: parseInt(page, 10), last_page: Math.max(1, Math.ceil(cnt[0].cnt / parseInt(limit, 10))) });
    } catch (e) { res.status(500).json({ message: e.message }); }
};

exports.createPurchaseReturn = async (req, res) => {
    const conn = await db.getConnection();
    try {
        await conn.beginTransaction();
        const {
            reference, date, supplier_id, supplier_name, invoice_id, gr_id, po_id, warehouse_id,
            return_type, tax_percentage, tax_amount, discount_amount, shipping_amount, total_amount,
            note, items = [], deduct_stock = true
        } = req.body;

        const retDate = accountingService.formatDate(date);
        const rType = return_type || (gr_id ? 'RETUR_PB' : 'RETUR_PEMBELIAN');
        const ref = reference || `${rType === 'RETUR_PB' ? 'RPB' : 'RP'}/${retDate.slice(2, 4)}/${retDate.slice(5, 7)}/${String(Date.now()).slice(-4)}`;

        let resolvedSuppName = supplier_name || null;
        if (!resolvedSuppName && supplier_id) {
            const [s] = await conn.query(`SELECT supplier_name FROM suppliers WHERE id = ?`, [supplier_id]);
            resolvedSuppName = s[0]?.supplier_name || 'Supplier';
        }

        const itemTotal = accountingService.round2(items.reduce((s, it) => s + accountingService.toNum(it.qty_returned || it.quantity) * accountingService.toNum(it.price || it.unit_price || 0), 0));
        const finalTax = accountingService.round2(tax_amount !== undefined ? tax_amount : (itemTotal * accountingService.toNum(tax_percentage) / 100));
        const finalTotal = accountingService.round2(total_amount || (itemTotal - accountingService.toNum(discount_amount) + finalTax + accountingService.toNum(shipping_amount)));

        const [ins] = await conn.query(
            `INSERT INTO purchase_returns (date, reference, supplier_id, supplier_name, invoice_id, gr_id, po_id, warehouse_id, return_type, tax_percentage, tax_amount, discount_percentage, discount_amount, shipping_amount, total_amount, paid_amount, due_amount, status, payment_status, note, items_json, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, 0, ?, 'Completed', 'Settled', ?, ?, NOW(), NOW())`,
            [retDate, ref, supplier_id || 0, resolvedSuppName || '-', invoice_id || null, gr_id || null, po_id || null, warehouse_id || 1, rType, tax_percentage || 0, finalTax, discount_amount || 0, shipping_amount || 0, finalTotal, finalTotal, note || null, JSON.stringify(items)]
        );
        const retId = ins.insertId;

        if (deduct_stock && Array.isArray(items) && items.length > 0) {
            const whId = Number(warehouse_id || 1);
            for (const it of items) {
                const qtyRet = accountingService.toNum(it.qty_returned || it.quantity);
                if (!it.product_id || qtyRet <= 0) continue;
                const cond = it.stock_condition || req.body.stock_condition || 'OK';
                await stockService.adjustWarehouseStock(conn, {
                    productId: it.product_id,
                    warehouseId: whId,
                    qty: -qtyRet,
                    condition: cond,
                    supplierId: it.supplier_id || supplier_id || null
                });
            }
        }

        // Reduce linked invoice due_amount if invoice_id given
        if (invoice_id && finalTotal > 0) {
            await conn.query(
                `UPDATE purchase_invoices SET due_amount = GREATEST(0, due_amount - ?), status = CASE WHEN due_amount - ? <= 0 THEN 'Paid' ELSE status END WHERE id = ?`,
                [finalTotal, finalTotal, invoice_id]
            );
        }

        // Jurnal Otomatis: Dr Hutang Dagang / Cr Persediaan + PPN Masukan
        let posted = null;
        if (finalTotal > 0) {
            const apCoa = await accountingService.resolveCoaId(conn, null, 'hutang_dagang', '21100');
            const invCoa = await accountingService.resolveCoaId(conn, null, 'persediaan_barang', '11200');
            const ppnCoa = await accountingService.resolveCoaId(conn, null, 'ppn_masukan', '11500');
            const dppCredit = accountingService.round2(finalTotal - finalTax);

            const jLines = [
                { account_id: apCoa, debit: finalTotal, credit: 0, description: `Pengurangan Hutang Retur ${ref}` },
                { account_id: invCoa, debit: 0, credit: dppCredit, description: `Retur Barang / Persediaan ${ref}` }
            ];
            if (finalTax > 0) {
                jLines.push({ account_id: ppnCoa, debit: 0, credit: finalTax, description: `Koreksi PPN Masukan Retur ${ref}` });
            }

            posted = await accountingService.postJournal(conn, {
                reference: `JV/${ref}`,
                date: retDate,
                description: `${rType === 'RETUR_PB' ? 'Retur Penerimaan Barang' : 'Retur Pembelian'} ${ref} (${resolvedSuppName || ''})`,
                sourceType: 'purchase_returns',
                sourceId: retId,
                journalType: 'AUTO',
                createdBy: req.user?.id || null,
                lines: jLines
            });
            await conn.query(`UPDATE purchase_returns SET journal_id = ? WHERE id = ?`, [posted.journalId, retId]);
        }

        // Link back to NG Disposal / Vendor Claim if triggered from a Vendor Claim return
        if (req.body.ng_disposal_id) {
            await conn.query(
                `UPDATE ng_disposals SET status = 'Completed', action_taken = 'Returned_To_Vendor', journal_id = COALESCE(?, journal_id), notes = CONCAT(COALESCE(notes, ''), ?), updated_at = NOW() WHERE id = ?`,
                [posted?.journalId || null, `\nRetur Pembelian: ${ref}`, Number(req.body.ng_disposal_id)]
            );
        }
        if (req.body.vendor_claim_id) {
            await conn.query(
                `UPDATE vendor_claims SET status = 'CREDITED', updated_at = NOW() WHERE id = ?`,
                [Number(req.body.vendor_claim_id)]
            );
        }

        await conn.commit();
        res.status(201).json({ success: true, id: retId, reference: ref, journal: posted });
    } catch (e) { await conn.rollback(); res.status(400).json({ message: e.message }); }
    finally { conn.release(); }
};

exports.deletePurchaseReturn = async (req, res) => {
    const conn = await db.getConnection();
    try {
        await conn.beginTransaction();
        await accountingService.deleteJournalBySource(conn, 'purchase_returns', req.params.id);
        await conn.query(`DELETE FROM purchase_returns WHERE id = ?`, [req.params.id]);
        await conn.commit();
        res.json({ success: true });
    } catch (e) { await conn.rollback(); res.status(500).json({ message: e.message }); }
    finally { conn.release(); }
};

// ═══════════════════════════════════════════════════════════════════════════
// 4. TRANSAKSI A.P. & JURNAL SUB-LEDGERS (AP / Pembelian / Biaya Impor)
// ═══════════════════════════════════════════════════════════════════════════
exports.getTransaksiAp = async (req, res) => {
    try {
        const [invoices] = await db.query(`
            SELECT 'Faktur Pembelian' AS tx_type, pi.id, pi.reference, DATE_FORMAT(pi.date, '%Y-%m-%d') AS date,
                   s.supplier_name, pi.total_amount AS debit_ap, pi.paid_amount AS credit_ap, pi.due_amount AS balance, pi.status, pi.journal_id
            FROM purchase_invoices pi
            LEFT JOIN suppliers s ON pi.supplier_id = s.id
            ORDER BY pi.date DESC, pi.id DESC LIMIT 200
        `);
        const [payments] = await db.query(`
            SELECT 'Pelunasan Hutang' AS tx_type, ap.id, ap.reference, DATE_FORMAT(ap.date, '%Y-%m-%d') AS date,
                   s.supplier_name, 0 AS debit_ap, ap.total_amount AS credit_ap, 0 AS balance, 'Paid' AS status, ap.journal_id
            FROM ap_payments ap
            LEFT JOIN suppliers s ON ap.supplier_id = s.id
            ORDER BY ap.date DESC, ap.id DESC LIMIT 200
        `);
        const [returns] = await db.query(`
            SELECT 'Retur Pembelian' AS tx_type, pr.id, pr.reference, DATE_FORMAT(pr.date, '%Y-%m-%d') AS date,
                   pr.supplier_name, 0 AS debit_ap, pr.total_amount AS credit_ap, 0 AS balance, pr.status, pr.journal_id
            FROM purchase_returns pr
            ORDER BY pr.date DESC, pr.id DESC LIMIT 200
        `);

        const combined = [...invoices, ...payments, ...returns].sort((a, b) => String(b.date).localeCompare(String(a.date)));
        const totalPayable = accountingService.round2(invoices.reduce((s, r) => s + accountingService.toNum(r.debit_ap), 0));
        const totalPaid = accountingService.round2(payments.reduce((s, r) => s + accountingService.toNum(r.credit_ap), 0));
        const totalReturned = accountingService.round2(returns.reduce((s, r) => s + accountingService.toNum(r.credit_ap), 0));
        const outstanding = accountingService.round2(invoices.reduce((s, r) => s + accountingService.toNum(r.balance), 0));

        res.json({
            success: true,
            data: serialize(combined),
            summary: { total_payable: totalPayable, total_paid: totalPaid, total_returned: totalReturned, outstanding }
        });
    } catch (e) { res.status(500).json({ message: e.message }); }
};

async function queryJournalsBySourceTypes(sourceTypes, req, res) {
    try {
        const { search = '', page = 1, limit = 20 } = req.query;
        const offset = (parseInt(page, 10) - 1) * parseInt(limit, 10);
        const placeholders = sourceTypes.map(() => '?').join(',');
        let where = `WHERE je.source_type IN (${placeholders})`;
        const params = [...sourceTypes];
        if (search) {
            where += ` AND (je.reference LIKE ? OR je.description LIKE ?)`;
            params.push(`%${search}%`, `%${search}%`);
        }
        const [cnt] = await db.query(`SELECT COUNT(*) AS cnt FROM journal_entries je ${where}`, params);
        const [rows] = await db.query(`
            SELECT je.*, DATE_FORMAT(je.date, '%Y-%m-%d') AS date_str,
                   COALESCE((SELECT SUM(jl.debit) FROM journal_entry_lines jl WHERE jl.journal_id = je.id), 0) AS total_debit,
                   COALESCE((SELECT SUM(jl.credit) FROM journal_entry_lines jl WHERE jl.journal_id = je.id), 0) AS total_credit
            FROM journal_entries je ${where}
            ORDER BY je.date DESC, je.id DESC LIMIT ? OFFSET ?
        `, [...params, parseInt(limit, 10), offset]);
        res.json({
            success: true,
            data: serialize(rows),
            total: cnt[0].cnt,
            current_page: parseInt(page, 10),
            last_page: Math.max(1, Math.ceil(cnt[0].cnt / parseInt(limit, 10)))
        });
    } catch (e) { res.status(500).json({ message: e.message }); }
}

exports.getApJournals = (req, res) => queryJournalsBySourceTypes(['purchase_invoices', 'ap_payments', 'purchase_returns'], req, res);
exports.getPurchaseJournals = (req, res) => queryJournalsBySourceTypes(['purchase_invoices', 'purchases_direct', 'goods_receipts', 'purchase_returns'], req, res);
exports.getImportExpenseJournals = (req, res) => queryJournalsBySourceTypes(['import_expenses'], req, res);
