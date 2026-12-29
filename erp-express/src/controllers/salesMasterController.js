const db = require('../config/db');
const accountingService = require('../services/accountingService');
const stockService = require('../services/stockService');

const cleanBody = (body) => {
    const data = { ...body };
    delete data.id;
    delete data.created_at;
    delete data.updated_at;
    delete data.salesman_name;
    for (const k in data) {
        if (data[k] === "" || data[k] === undefined) {
            data[k] = null;
        } else if (typeof data[k] === 'string' && data[k].length > 10 && data[k].includes('T') && data[k].endsWith('Z')) {
            const d = new Date(data[k]);
            if (!isNaN(d.getTime())) {
                data[k] = d.toISOString().slice(0, 19).replace('T', ' ');
            }
        }
    }
    return data;
};

// Utility to generate standard controllers for single-table entities without details
const createStandardCrud = (table, searchCols = ['name', 'reference']) => {
    return {
        getAll: async (req, res) => {
            try {
                const { search, page = 1, limit = 10 } = req.query;
                const offset = (parseInt(page)-1) * parseInt(limit);
                let q = `SELECT * FROM ${table} WHERE 1=1`;
                const params = [];
                if (search) {
                    const conditions = searchCols.map(c => `${c} LIKE ?`).join(' OR ');
                    q += ` AND (${conditions})`;
                    for (let i=0; i<searchCols.length; i++) params.push(`%${search}%`);
                }
                const [cnt] = await db.query(q.replace('*', 'COUNT(*) as cnt'), params);
                q += ` ORDER BY id DESC LIMIT ${parseInt(limit)} OFFSET ${parseInt(offset)}`;
                const [rows] = await db.query(q, params);
                res.json({ success: true, data: rows, total: cnt[0].cnt, current_page: parseInt(page), last_page: Math.ceil(cnt[0].cnt / parseInt(limit)) });
            } catch (e) { res.status(500).json({ message: e.message }); }
        },
        getById: async (req, res) => {
            try {
                const [rows] = await db.execute(`SELECT * FROM ${table} WHERE id=?`, [req.params.id]);
                if (!rows.length) return res.status(404).json({ message: 'Not found' });
                res.json({ success: true, data: rows[0] });
            } catch (e) { res.status(500).json({ message: e.message }); }
        },
        create: async (req, res) => {
            try {
                const body = cleanBody(req.body);
                const keys = Object.keys(body);
                const values = Object.values(body);
                const placeholders = keys.map(() => '?').join(',');
                const q = `INSERT INTO ${table} (${keys.join(',')}, created_at, updated_at) VALUES (${placeholders}, NOW(), NOW())`;
                const [result] = await db.query(q, values);
                res.status(201).json({ success: true, id: result.insertId });
            } catch (e) { res.status(500).json({ message: e.message }); }
        },
        update: async (req, res) => {
            try {
                const body = cleanBody(req.body);
                const keys = Object.keys(body);
                const values = Object.values(body);
                const setString = keys.map(k => `${k}=?`).join(',');
                const q = `UPDATE ${table} SET ${setString}, updated_at=NOW() WHERE id=?`;
                await db.query(q, [...values, req.params.id]);
                res.json({ success: true });
            } catch (e) { res.status(500).json({ message: e.message }); }
        },
        delete: async (req, res) => {
            try {
                await db.execute(`DELETE FROM ${table} WHERE id=?`, [req.params.id]);
                res.json({ success: true });
            } catch (e) { res.status(500).json({ message: e.message }); }
        }
    };
};

const salesman = createStandardCrud('salesman', ['name', 'code', 'sales_team', 'area', 'nik_employee']);
const tipe_customer = createStandardCrud('tipe_customer', ['name']);
const grup_customer = createStandardCrud('grup_customer', ['name']);
const penagihan_piutang = createStandardCrud('penagihan_piutang', ['reference', 'invoice_reference']);
const penerimaan_piutang = {
    ...createStandardCrud('penerimaan_piutang', ['reference', 'penagihan_reference']),
    create: async (req, res) => {
        const conn = await db.getConnection();
        try {
            await conn.beginTransaction();
            const body = cleanBody(req.body);
            const reference = body.reference || `RCP/${accountingService.formatDate(new Date()).slice(2,7).replace('-','/')}/${String(Date.now()).slice(-4)}`;
            const recDate = body.received_date || accountingService.formatDate(new Date());
            const status = body.status || 'Posted';
            const [ins] = await conn.query(
                `INSERT INTO penerimaan_piutang (reference, customer_id, penagihan_reference, amount_received, payment_method, bank_account_id, coa_id, received_date, note, status, created_at, updated_at)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW(), NOW())`,
                [reference, body.customer_id || null, body.penagihan_reference || null, body.amount_received || 0, body.payment_method || 'Transfer Bank', body.bank_account_id || null, body.coa_id || null, recDate, body.note || null, status]
            );
            const recId = ins.insertId;
            const amt = accountingService.round2(body.amount_received || 0);
            if (amt > 0 && String(status).toLowerCase() !== 'cancelled') {
                const isCash = String(body.payment_method || '').toLowerCase().includes('kas') || String(body.payment_method || '').toLowerCase().includes('tunai');
                const debitCoa = await accountingService.resolveBankCoaId(conn, body.bank_account_id, isCash ? 'kas_besar' : 'bank_default', isCash ? '11102' : '11110');
                const arCoa = await accountingService.resolveCoaId(conn, body.coa_id, 'piutang_usaha', '11300');
                const posted = await accountingService.postJournal(conn, {
                    reference: `JV/${reference}`,
                    date: recDate,
                    description: `Penerimaan Piutang ${reference} (${body.penagihan_reference || '-'})`,
                    sourceType: 'penerimaan_piutang',
                    sourceId: recId,
                    journalType: 'AUTO',
                    createdBy: req.user?.id || null,
                    lines: [
                        { account_id: debitCoa, debit: amt, credit: 0, description: `Penerimaan Kas/Bank ${reference}` },
                        { account_id: arCoa, debit: 0, credit: amt, description: `Pelunasan Piutang Usaha ${reference}` }
                    ]
                });
                await conn.query(`UPDATE penerimaan_piutang SET journal_id = ? WHERE id = ?`, [posted?.journalId || null, recId]);
            }
            await conn.commit();
            res.status(201).json({ success: true, id: recId, reference });
        } catch (e) { await conn.rollback(); res.status(500).json({ message: e.message }); }
        finally { conn.release(); }
    },
    update: async (req, res) => {
        const conn = await db.getConnection();
        try {
            await conn.beginTransaction();
            const { id } = req.params;
            const body = cleanBody(req.body);
            const recDate = body.received_date || accountingService.formatDate(new Date());
            const status = body.status || 'Posted';
            await conn.query(
                `UPDATE penerimaan_piutang SET customer_id=?, penagihan_reference=?, amount_received=?, payment_method=?, bank_account_id=?, coa_id=?, received_date=?, note=?, status=?, updated_at=NOW() WHERE id=?`,
                [body.customer_id || null, body.penagihan_reference || null, body.amount_received || 0, body.payment_method || 'Transfer Bank', body.bank_account_id || null, body.coa_id || null, recDate, body.note || null, status, id]
            );
            const [rows] = await conn.query(`SELECT reference FROM penerimaan_piutang WHERE id=?`, [id]);
            const reference = rows[0]?.reference || `RCP-${id}`;
            const amt = accountingService.round2(body.amount_received || 0);
            if (amt > 0 && String(status).toLowerCase() !== 'cancelled') {
                const isCash = String(body.payment_method || '').toLowerCase().includes('kas') || String(body.payment_method || '').toLowerCase().includes('tunai');
                const debitCoa = await accountingService.resolveBankCoaId(conn, body.bank_account_id, isCash ? 'kas_besar' : 'bank_default', isCash ? '11102' : '11110');
                const arCoa = await accountingService.resolveCoaId(conn, body.coa_id, 'piutang_usaha', '11300');
                const posted = await accountingService.postJournal(conn, {
                    reference: `JV/${reference}`,
                    date: recDate,
                    description: `Penerimaan Piutang ${reference}`,
                    sourceType: 'penerimaan_piutang',
                    sourceId: id,
                    journalType: 'AUTO',
                    createdBy: req.user?.id || null,
                    lines: [
                        { account_id: debitCoa, debit: amt, credit: 0, description: `Penerimaan Kas/Bank ${reference}` },
                        { account_id: arCoa, debit: 0, credit: amt, description: `Pelunasan Piutang Usaha ${reference}` }
                    ]
                });
                await conn.query(`UPDATE penerimaan_piutang SET journal_id = ? WHERE id = ?`, [posted?.journalId || null, id]);
            } else {
                await accountingService.deleteJournalBySource(conn, 'penerimaan_piutang', id);
            }
            await conn.commit();
            res.json({ success: true });
        } catch (e) { await conn.rollback(); res.status(500).json({ message: e.message }); }
        finally { conn.release(); }
    },
    delete: async (req, res) => {
        const conn = await db.getConnection();
        try {
            await conn.beginTransaction();
            await accountingService.deleteJournalBySource(conn, 'penerimaan_piutang', req.params.id);
            await conn.execute(`DELETE FROM penerimaan_piutang WHERE id=?`, [req.params.id]);
            await conn.commit();
            res.json({ success: true });
        } catch (e) { await conn.rollback(); res.status(500).json({ message: e.message }); }
        finally { conn.release(); }
    }
};
const tanda_terima = createStandardCrud('tanda_terima', ['reference', 'invoice_reference']);
const jurnal_ar = {
    ...createStandardCrud('jurnal_ar', ['reference', 'transaction_reference']),
    create: async (req, res) => {
        const conn = await db.getConnection();
        try {
            await conn.beginTransaction();
            const body = cleanBody(req.body);
            const reference = body.reference || `JAR-${Date.now()}`;
            const txDate = body.date || accountingService.formatDate(new Date());
            const debit = accountingService.round2(body.debit || 0);
            const credit = accountingService.round2(body.credit || 0);
            const [ins] = await conn.query(
                `INSERT INTO jurnal_ar (reference, customer_id, transaction_reference, debit, credit, date, description, coa_id, created_at, updated_at)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, NOW(), NOW())`,
                [reference, body.customer_id || null, body.transaction_reference || null, debit, credit, txDate, body.description || null, body.coa_id || null]
            );
            const amt = debit > 0 ? debit : credit;
            if (amt > 0) {
                const arCoa = await accountingService.resolveCoaId(conn, null, 'piutang_usaha', '11300');
                const counterCoa = await accountingService.resolveCoaId(conn, body.coa_id, debit > 0 ? 'penjualan' : 'bank_default', debit > 0 ? '41000' : '11110');
                const posted = await accountingService.postJournal(conn, {
                    reference: `JV/${reference}`,
                    date: txDate,
                    description: `Jurnal A.R. ${reference} - ${body.description || ''}`,
                    sourceType: 'jurnal_ar',
                    sourceId: ins.insertId,
                    journalType: 'AUTO',
                    lines: debit > 0
                        ? [{ account_id: arCoa, debit: amt, credit: 0, description: body.description || reference }, { account_id: counterCoa, debit: 0, credit: amt, description: body.description || reference }]
                        : [{ account_id: counterCoa, debit: amt, credit: 0, description: body.description || reference }, { account_id: arCoa, debit: 0, credit: amt, description: body.description || reference }]
                });
                await conn.query(`UPDATE jurnal_ar SET journal_id = ? WHERE id = ?`, [posted?.journalId || null, ins.insertId]);
            }
            await conn.commit();
            res.status(201).json({ success: true, id: ins.insertId });
        } catch (e) { await conn.rollback(); res.status(500).json({ message: e.message }); }
        finally { conn.release(); }
    },
    delete: async (req, res) => {
        const conn = await db.getConnection();
        try {
            await conn.beginTransaction();
            await accountingService.deleteJournalBySource(conn, 'jurnal_ar', req.params.id);
            await conn.execute(`DELETE FROM jurnal_ar WHERE id=?`, [req.params.id]);
            await conn.commit();
            res.json({ success: true });
        } catch (e) { await conn.rollback(); res.status(500).json({ message: e.message }); }
        finally { conn.release(); }
    }
};
const jurnal_penjualan = {
    ...createStandardCrud('jurnal_penjualan', ['reference', 'invoice_reference']),
    create: async (req, res) => {
        const conn = await db.getConnection();
        try {
            await conn.beginTransaction();
            const body = cleanBody(req.body);
            const reference = body.reference || `JSAL-${Date.now()}`;
            const txDate = body.date || accountingService.formatDate(new Date());
            const debit = accountingService.round2(body.debit || 0);
            const credit = accountingService.round2(body.credit || 0);
            const [ins] = await conn.query(
                `INSERT INTO jurnal_penjualan (reference, customer_id, invoice_reference, debit, credit, date, description, coa_id, created_at, updated_at)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, NOW(), NOW())`,
                [reference, body.customer_id || null, body.invoice_reference || null, debit, credit, txDate, body.description || null, body.coa_id || null]
            );
            const amt = credit > 0 ? credit : debit;
            if (amt > 0) {
                const arCoa = await accountingService.resolveCoaId(conn, body.coa_id, 'piutang_usaha', '11300');
                const salesCoa = await accountingService.resolveCoaId(conn, null, 'penjualan', '41000');
                const posted = await accountingService.postJournal(conn, {
                    reference: `JV/${reference}`,
                    date: txDate,
                    description: `Jurnal Penjualan ${reference} - ${body.description || ''}`,
                    sourceType: 'jurnal_penjualan',
                    sourceId: ins.insertId,
                    journalType: 'AUTO',
                    lines: [
                        { account_id: arCoa, debit: amt, credit: 0, description: body.description || reference },
                        { account_id: salesCoa, debit: 0, credit: amt, description: body.description || reference }
                    ]
                });
                await conn.query(`UPDATE jurnal_penjualan SET journal_id = ? WHERE id = ?`, [posted?.journalId || null, ins.insertId]);
            }
            await conn.commit();
            res.status(201).json({ success: true, id: ins.insertId });
        } catch (e) { await conn.rollback(); res.status(500).json({ message: e.message }); }
        finally { conn.release(); }
    },
    delete: async (req, res) => {
        const conn = await db.getConnection();
        try {
            await conn.beginTransaction();
            await accountingService.deleteJournalBySource(conn, 'jurnal_penjualan', req.params.id);
            await conn.execute(`DELETE FROM jurnal_penjualan WHERE id=?`, [req.params.id]);
            await conn.commit();
            res.json({ success: true });
        } catch (e) { await conn.rollback(); res.status(500).json({ message: e.message }); }
        finally { conn.release(); }
    }
};
const rumus_komisi = createStandardCrud('rumus_komisi', ['name']);
const komisi_per_item = {
    getAll: async (req, res) => {
        try {
            const { search, page = 1, limit = 10 } = req.query;
            const offset = (parseInt(page)-1) * parseInt(limit);
            let q = `SELECT k.*, s.name as salesman_name FROM komisi_per_item k LEFT JOIN salesman s ON k.salesman_id = s.id WHERE 1=1`;
            const params = [];
            if (search) {
                q += ' AND (k.product_name LIKE ? OR k.product_code LIKE ? OR s.name LIKE ?)';
                params.push(`%${search}%`, `%${search}%`, `%${search}%`);
            }
            const [cnt] = await db.query(q.replace('k.*, s.name as salesman_name', 'COUNT(*) as cnt'), params);
            q += ` ORDER BY k.id DESC LIMIT ${parseInt(limit)} OFFSET ${parseInt(offset)}`;
            const [rows] = await db.query(q, params);
            res.json({ success: true, data: rows, total: cnt[0].cnt, current_page: parseInt(page), last_page: Math.ceil(cnt[0].cnt / parseInt(limit)) });
        } catch (e) { res.status(500).json({ message: e.message }); }
    },
    getById: async (req, res) => {
        try {
            const [rows] = await db.execute(`SELECT k.*, s.name as salesman_name FROM komisi_per_item k LEFT JOIN salesman s ON k.salesman_id = s.id WHERE k.id=?`, [req.params.id]);
            if (!rows.length) return res.status(404).json({ message: 'Not found' });
            res.json({ success: true, data: rows[0] });
        } catch (e) { res.status(500).json({ message: e.message }); }
    },
    create: createStandardCrud('komisi_per_item').create,
    update: createStandardCrud('komisi_per_item').update,
    delete: createStandardCrud('komisi_per_item').delete,
};
const weekday_settings = createStandardCrud('weekday_settings', ['day_name']);
const scan_product_log = createStandardCrud('scan_product_log', ['product_name', 'product_code']);

// Retur Penjualan (Has details)
const retur_penjualan = {
    getAll: async (req, res) => {
        try {
            const { search, page = 1, limit = 10 } = req.query;
            const offset = (parseInt(page)-1) * parseInt(limit);
            let q = `SELECT t.*, c.customer_name FROM retur_penjualan t LEFT JOIN customers c ON t.customer_id = c.id WHERE 1=1`;
            const params = [];
            if (search) { q += ' AND (t.reference LIKE ? OR c.customer_name LIKE ?)'; params.push(`%${search}%`,`%${search}%`); }
            const [cnt] = await db.query(q.replace('t.*, c.customer_name','COUNT(*) as cnt'), params);
            q += ` ORDER BY t.id DESC LIMIT ${parseInt(limit)} OFFSET ${parseInt(offset)}`;
            const [rows] = await db.query(q, params);
            res.json({ success: true, data: rows, total: cnt[0].cnt, current_page: parseInt(page), last_page: Math.ceil(cnt[0].cnt / parseInt(limit)) });
        } catch (e) { res.status(500).json({ message: e.message }); }
    },
    getById: async (req, res) => {
        try {
            const [rows] = await db.execute(`SELECT t.*, c.customer_name FROM retur_penjualan t LEFT JOIN customers c ON t.customer_id = c.id WHERE t.id=?`, [req.params.id]);
            if (!rows.length) return res.status(404).json({ message: 'Not found' });
            const [details] = await db.execute(`SELECT * FROM retur_penjualan_details WHERE retur_id=?`, [req.params.id]);
            res.json({ success: true, data: { ...rows[0], details } });
        } catch (e) { res.status(500).json({ message: e.message }); }
    },
    create: async (req, res) => {
        const conn = await db.getConnection();
        try {
            await conn.beginTransaction();
            const { customer_id, invoice_reference, return_date, reason, status, items, details } = req.body;
            const finalItems = items || details || [];
            const reference = req.body.reference || 'RET-' + Date.now();
            const finalStatus = status || 'Posted';
            const totalRet = accountingService.round2(finalItems.reduce((s, it) => s + accountingService.toNum(it.qty_returned || 0) * accountingService.toNum(it.price || 0), 0));
            const [h] = await conn.query(
                `INSERT INTO retur_penjualan (reference, customer_id, invoice_reference, return_date, reason, total_amount, status, created_at, updated_at) VALUES (?,?,?,?,?,?,?,NOW(),NOW())`,
                [reference, customer_id||null, invoice_reference||null, return_date||accountingService.formatDate(new Date()), reason||null, totalRet, finalStatus]
            );
            const retid = h.insertId;
            let totalHppReversal = 0;
            const retCond = req.body.stock_condition || 'Quarantine';
            for (const it of finalItems) {
                const qRet = accountingService.toNum(it.qty_returned || 0);
                await conn.query(
                    `INSERT INTO retur_penjualan_details (retur_id, product_id, product_name, product_code, product_unit, qty_returned, price, sub_total, created_at) VALUES (?,?,?,?,?,?,?,?,NOW())`,
                    [retid, it.product_id||null, it.product_name, it.product_code||null, it.product_unit||null, qRet, it.price||0, qRet*(it.price||0)]
                );
                if (it.product_id && qRet > 0 && String(finalStatus).toLowerCase() !== 'cancelled') {
                    const itCond = it.stock_condition || retCond;
                    const unitCost = await stockService.resolveProductUnitCost(conn, it.product_id, 3);
                    totalHppReversal += accountingService.round2(qRet * unitCost);
                    await stockService.adjustWarehouseStock(conn, {
                        productId: it.product_id,
                        warehouseId: 3,
                        qty: qRet,
                        condition: itCond,
                        hpp: unitCost
                    });
                    if (itCond === 'NG' || itCond === 'Quarantine') {
                        await stockService.createLinkedNgRecord(conn, {
                            productId: it.product_id,
                            warehouseId: 3,
                            qty: qRet,
                            condition: itCond,
                            sourceType: 'Customer_Claim',
                            sourceId: retid,
                            actionTaken: 'Sent_To_Crusher',
                            reason: reason || `Retur Penjualan NG ${reference}`,
                            processedBy: req.user?.name || 'Admin Penjualan',
                            userId: req.user?.id || 1,
                            addStockToWarehouse: false
                        });
                    }
                }
            }
            if ((totalRet > 0 || totalHppReversal > 0) && String(finalStatus).toLowerCase() !== 'cancelled') {
                const retCoa = await accountingService.resolveCoaId(conn, null, 'retur_penjualan', '41100');
                const arCoa = await accountingService.resolveCoaId(conn, null, 'piutang_usaha', '11300');
                const jLines = [];
                if (totalRet > 0) {
                    jLines.push({ account_id: retCoa, debit: totalRet, credit: 0, description: `Retur Penjualan ${reference}` });
                    jLines.push({ account_id: arCoa, debit: 0, credit: totalRet, description: `Pengurangan Piutang Retur ${reference}` });
                }
                if (totalHppReversal > 0) {
                    const fgCoa = await accountingService.resolveCoaId(conn, null, 'persediaan_fg', '11420');
                    const hppCoa = await accountingService.resolveCoaId(conn, null, 'hpp', '51000');
                    if (fgCoa && hppCoa) {
                        jLines.push({ account_id: fgCoa, debit: totalHppReversal, credit: 0, description: `Penerimaan Retur ke Persediaan FG ${reference}` });
                        jLines.push({ account_id: hppCoa, debit: 0, credit: totalHppReversal, description: `Pembalikan HPP Retur ${reference}` });
                    }
                }
                if (jLines.length >= 2) {
                    const posted = await accountingService.postJournal(conn, {
                        reference: `JV/${reference}`,
                        date: return_date || new Date(),
                        description: `Retur Penjualan ${reference} (${invoice_reference || '-'})`,
                        sourceType: 'retur_penjualan',
                        sourceId: retid,
                        journalType: 'AUTO',
                        lines: jLines
                    });
                    await conn.query(`UPDATE retur_penjualan SET journal_id = ? WHERE id = ?`, [posted?.journalId || null, retid]);
                }
            }
            await conn.commit();
            res.status(201).json({ success: true, id: retid, reference });
        } catch (e) { await conn.rollback(); res.status(500).json({ message: e.message }); }
        finally { conn.release(); }
    },
    update: async (req, res) => {
        const conn = await db.getConnection();
        try {
            await conn.beginTransaction();
            const { id } = req.params;
            const { customer_id, invoice_reference, return_date, reason, status, items, details } = req.body;
            const finalItems = items || details;
            const finalStatus = status || 'Posted';
            let totalRet = 0;
            if (finalItems) {
                totalRet = accountingService.round2(finalItems.reduce((s, it) => s + accountingService.toNum(it.qty_returned || 0) * accountingService.toNum(it.price || 0), 0));
                await conn.execute(`DELETE FROM retur_penjualan_details WHERE retur_id=?`, [id]);
                for (const it of finalItems) {
                    await conn.query(
                        `INSERT INTO retur_penjualan_details (retur_id, product_id, product_name, product_code, product_unit, qty_returned, price, sub_total, created_at) VALUES (?,?,?,?,?,?,?,?,NOW())`,
                        [id, it.product_id||null, it.product_name, it.product_code||null, it.product_unit||null, it.qty_returned||0, it.price||0, (it.qty_returned||0)*(it.price||0)]
                    );
                }
            }
            await conn.query(
                `UPDATE retur_penjualan SET customer_id=?, invoice_reference=?, return_date=?, reason=?, total_amount=?, status=?, updated_at=NOW() WHERE id=?`,
                [customer_id||null, invoice_reference||null, return_date||accountingService.formatDate(new Date()), reason||null, totalRet, finalStatus, id]
            );
            const [hdr] = await conn.query(`SELECT reference FROM retur_penjualan WHERE id=?`, [id]);
            const ref = hdr[0]?.reference || `RET-${id}`;
            if (totalRet > 0 && String(finalStatus).toLowerCase() !== 'cancelled') {
                const retCoa = await accountingService.resolveCoaId(conn, null, 'retur_penjualan', '41100');
                const arCoa = await accountingService.resolveCoaId(conn, null, 'piutang_usaha', '11300');
                const posted = await accountingService.postJournal(conn, {
                    reference: `JV/${ref}`,
                    date: return_date || new Date(),
                    description: `Retur Penjualan ${ref}`,
                    sourceType: 'retur_penjualan',
                    sourceId: id,
                    journalType: 'AUTO',
                    lines: [
                        { account_id: retCoa, debit: totalRet, credit: 0, description: `Retur Penjualan ${ref}` },
                        { account_id: arCoa, debit: 0, credit: totalRet, description: `Pengurangan Piutang Retur ${ref}` }
                    ]
                });
                await conn.query(`UPDATE retur_penjualan SET journal_id = ? WHERE id = ?`, [posted?.journalId || null, id]);
            } else {
                await accountingService.deleteJournalBySource(conn, 'retur_penjualan', id);
            }
            await conn.commit();
            res.json({ success: true });
        } catch (e) { await conn.rollback(); res.status(500).json({ message: e.message }); }
        finally { conn.release(); }
    },
    delete: async (req, res) => {
        const conn = await db.getConnection();
        try {
            await conn.beginTransaction();
            await accountingService.deleteJournalBySource(conn, 'retur_penjualan', req.params.id);
            await conn.execute(`DELETE FROM retur_penjualan WHERE id=?`, [req.params.id]);
            await conn.commit();
            res.json({ success: true });
        } catch (e) { await conn.rollback(); res.status(500).json({ message: e.message }); }
        finally { conn.release(); }
    }
};

module.exports = {
    salesman,
    tipe_customer,
    grup_customer,
    penagihan_piutang,
    penerimaan_piutang,
    retur_penjualan,
    tanda_terima,
    jurnal_ar,
    jurnal_penjualan,
    rumus_komisi,
    komisi_per_item,
    weekday_settings,
    scan_product_log
};
