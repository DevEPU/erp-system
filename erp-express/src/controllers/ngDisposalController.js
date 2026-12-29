const db = require('../config/db');
const stockService = require('../services/stockService');
const accountingService = require('../services/accountingService');

// Utility for BigInt & Date serialization
const serialize = (data) => {
    if (!data) return data;
    const transform = (obj) => {
        if (obj === null || typeof obj !== 'object') return obj;
        if (Array.isArray(obj)) return obj.map(transform);
        const newObj = {};
        for (const [k, v] of Object.entries(obj)) {
            if (typeof v === 'bigint') newObj[k] = v.toString();
            else if (v instanceof Date) {
                const Y = v.getFullYear(), M = String(v.getMonth() + 1).padStart(2, '0'), D = String(v.getDate()).padStart(2, '0');
                newObj[k] = `${Y}-${M}-${D}`;
            } else if (typeof v === 'object') newObj[k] = transform(v);
            else newObj[k] = v;
        }
        return newObj;
    };
    return transform(data);
};

// Generate NG Disposal Reference
async function generateDisposalReference(connection, typeCode) {
    const now = new Date();
    const year = now.getFullYear().toString().slice(-2);
    const month = String(now.getMonth() + 1).padStart(2, '0');
    const prefix = `NG/${typeCode}/${year}/${month}/`;
    const searchPrefix = `NG/${typeCode}/${year}/%`;

    const [latest] = await connection.execute(
        'SELECT reference_no FROM ng_disposals WHERE reference_no LIKE ? ORDER BY id DESC LIMIT 1',
        [searchPrefix]
    );

    let sequence = 1;
    if (latest.length > 0) {
        const parts = latest[0].reference_no.split('/');
        const lastSeqStr = parts[parts.length - 1];
        if (!isNaN(parseInt(lastSeqStr))) {
            sequence = parseInt(lastSeqStr) + 1;
        }
    }
    return `${prefix}${String(sequence).padStart(4, '0')}`;
}

async function resolveWarehouseNgAvailable(connection, productId, warehouseId, preferCondition = 'NG') {
    const [rows] = await connection.execute(
        `SELECT COALESCE(stock_condition, 'OK') as cond, COALESCE(SUM(qty_stock), 0) as qty
         FROM warehouse_stocks
         WHERE product_id = ? AND warehouse_id = ? AND COALESCE(stock_condition, 'OK') IN ('NG', 'Quarantine', 'Hold')
         GROUP BY COALESCE(stock_condition, 'OK')`,
        [productId, warehouseId]
    );
    const map = {};
    for (const r of rows) map[r.cond] = Number(r.qty || 0);
    if ((map[preferCondition] || 0) > 0) return preferCondition;
    if ((map['NG'] || 0) > 0) return 'NG';
    if ((map['Quarantine'] || 0) > 0) return 'Quarantine';
    if ((map['Hold'] || 0) > 0) return 'Hold';
    return preferCondition;
}

// ============================================
// GET /api/ng-disposals — List semua NG Disposals
// ============================================
exports.getDisposals = async (req, res) => {
    try {
        const { disposal_type, status, source_type, action_taken, search, product_id, limit = 50, page = 1 } = req.query;
        const offset = (parseInt(page) - 1) * parseInt(limit);

        let query = `
            SELECT d.*, 
                   p.product_name, p.product_code, p.product_unit, p.product_type,
                   COALESCE(NULLIF(d.ng_unit_cost, 0), NULLIF(p.purchase_price, 0), p.product_price, 0) as effective_ng_unit_cost,
                   CASE WHEN COALESCE(d.ng_total_value, 0) > 0 THEN d.ng_total_value
                        ELSE ROUND(d.qty * COALESCE(NULLIF(d.ng_unit_cost, 0), NULLIF(p.purchase_price, 0), p.product_price, 0), 2)
                   END as computed_ng_value,
                   wo.reference as wo_reference,
                   sw.name as source_warehouse_name, sw.short_name as source_warehouse_short,
                   rp.product_name as regrind_product_name, rp.product_code as regrind_product_code, rp.product_unit as regrind_product_unit,
                   COALESCE(NULLIF(d.regrind_unit_cost, 0), NULLIF(rp.purchase_price, 0), rp.product_price, 0) as effective_regrind_unit_cost
            FROM ng_disposals d
            JOIN products p ON d.product_id = p.id
            LEFT JOIN work_orders wo ON d.work_order_id = wo.id
            LEFT JOIN warehouses sw ON d.source_warehouse_id = sw.id
            LEFT JOIN products rp ON d.regrind_product_id = rp.id
            WHERE 1=1
        `;
        const params = [];

        if (product_id) {
            query += ' AND (d.product_id = ? OR d.regrind_product_id = ?)';
            params.push(Number(product_id), Number(product_id));
        }
        if (disposal_type && disposal_type !== 'all') {
            query += ' AND d.disposal_type = ?';
            params.push(disposal_type);
        }
        if (status && status !== 'all') {
            query += ' AND d.status = ?';
            params.push(status);
        }
        if (source_type && source_type !== 'all') {
            query += ' AND d.source_type = ?';
            params.push(source_type);
        }
        if (action_taken && action_taken !== 'all') {
            query += ' AND d.action_taken = ?';
            params.push(action_taken);
        }
        if (search) {
            query += ' AND (d.reference_no LIKE ? OR p.product_name LIKE ? OR p.product_code LIKE ? OR wo.reference LIKE ?)';
            params.push(`%${search}%`, `%${search}%`, `%${search}%`, `%${search}%`);
        }

        query += ' ORDER BY d.id DESC LIMIT ? OFFSET ?';
        params.push(parseInt(limit), offset);

        const [rows] = await db.query(query, params);

        let countQuery = 'SELECT COUNT(*) as total FROM ng_disposals d JOIN products p ON d.product_id = p.id LEFT JOIN work_orders wo ON d.work_order_id = wo.id WHERE 1=1';
        const countParams = [];
        if (product_id) {
            countQuery += ' AND (d.product_id = ? OR d.regrind_product_id = ?)';
            countParams.push(Number(product_id), Number(product_id));
        }
        if (disposal_type && disposal_type !== 'all') {
            countQuery += ' AND d.disposal_type = ?';
            countParams.push(disposal_type);
        }
        if (status && status !== 'all') {
            countQuery += ' AND d.status = ?';
            countParams.push(status);
        }
        if (source_type && source_type !== 'all') {
            countQuery += ' AND d.source_type = ?';
            countParams.push(source_type);
        }
        if (action_taken && action_taken !== 'all') {
            countQuery += ' AND d.action_taken = ?';
            countParams.push(action_taken);
        }
        if (search) {
            countQuery += ' AND (d.reference_no LIKE ? OR p.product_name LIKE ? OR p.product_code LIKE ? OR wo.reference LIKE ?)';
            countParams.push(`%${search}%`, `%${search}%`, `%${search}%`, `%${search}%`);
        }
        const [[{ total }]] = await db.query(countQuery, countParams);

        return res.json({ success: true, data: serialize(rows), total });
    } catch (err) {
        console.error('getDisposals error:', err);
        return res.status(500).json({ message: err.message });
    }
};

// ============================================
// GET /api/ng-disposals/:id — Detail Disposal
// ============================================
exports.getDisposalById = async (req, res) => {
    try {
        const { id } = req.params;
        const [rows] = await db.execute(`
            SELECT d.*, 
                   p.product_name, p.product_code, p.product_unit, p.product_type,
                   wo.reference as wo_reference, wo.target_qty as wo_target_qty,
                   wo.parent_product_id as wo_product_id,
                   wp.product_name as wo_product_name,
                   sw.name as source_warehouse_name, sw.short_name as source_warehouse_short,
                   rp.product_name as regrind_product_name, rp.product_code as regrind_product_code, rp.product_unit as regrind_product_unit,
                   po.qty_ok as production_qty_ok, po.qty_ng as production_qty_ng, po.ng_type as production_ng_type
            FROM ng_disposals d
            JOIN products p ON d.product_id = p.id
            LEFT JOIN work_orders wo ON d.work_order_id = wo.id
            LEFT JOIN warehouses sw ON d.source_warehouse_id = sw.id
            LEFT JOIN products wp ON wo.parent_product_id = wp.id
            LEFT JOIN products rp ON d.regrind_product_id = rp.id
            LEFT JOIN production_outputs po ON d.source_id = po.id AND d.source_type = 'Production'
            WHERE d.id = ?
        `, [id]);

        if (rows.length === 0) {
            return res.status(404).json({ message: 'Data NG disposal tidak ditemukan.' });
        }

        return res.json({ success: true, data: serialize(rows[0]) });
    } catch (err) {
        console.error('getDisposalById error:', err);
        return res.status(500).json({ message: err.message });
    }
};

// ============================================
// POST /api/ng-disposals/from-production — Buat Disposal dari Produksi NG
// ============================================
exports.createFromProduction = async (req, res) => {
    const connection = await db.getConnection();
    try {
        await connection.beginTransaction();

        const { production_output_id, work_order_id, product_id, qty, reason, action_taken, notes, source_warehouse_id } = req.body;

        if (!production_output_id || !product_id || !qty || !action_taken) {
            return res.status(400).json({ message: 'Harap isi semua field yang diperlukan.' });
        }

        const [poRows] = await connection.execute(
            'SELECT po.*, pro.wo_id FROM production_outputs po LEFT JOIN planning_produksi pro ON po.pro_id = pro.id WHERE po.id = ?',
            [production_output_id]
        );
        const resolvedWoId = work_order_id || poRows[0]?.wo_id || null;
        const originWh = Number(source_warehouse_id || 2);

        const [prodRows] = await connection.execute('SELECT product_type, product_name FROM products WHERE id = ?', [product_id]);
        const prodTypeStr = prodRows[0]?.product_type || '';
        const prodName = prodRows[0]?.product_name || `#${product_id}`;

        let disposalType = 'WIP_Crusher';
        if (action_taken === 'Disposed') {
            disposalType = prodTypeStr.toLowerCase().includes('finished') ? 'FG_Disposal' : (prodTypeStr.toLowerCase().includes('wip') || prodTypeStr.toLowerCase().includes('progress') ? 'WIP_Disposal' : 'Material_Disposal');
        } else if (action_taken === 'Sent_To_Crusher') {
            disposalType = prodTypeStr.toLowerCase().includes('finished') ? 'FG_Crusher' : 'WIP_Crusher';
        } else if (action_taken === 'Returned_To_Vendor') {
            disposalType = 'Material_Disposal';
        } else if (action_taken === 'Rework' || action_taken === 'Released_OK') {
            disposalType = 'WIP_Rework';
        }

        const typeCodeMap = {
            'Sent_To_Crusher': 'CRS',
            'Disposed': 'DIS',
            'Returned_To_Vendor': 'VCL',
            'Rework': 'RWK',
            'Released_OK': 'REL'
        };
        const typeCode = typeCodeMap[action_taken] || 'DIS';
        const referenceNo = await generateDisposalReference(connection, typeCode);

        const ngQty = Number(qty);
        const ngUnitCost = await stockService.resolveProductUnitCost(connection, product_id, originWh);
        const ngTotalValue = accountingService.round2(ngQty * ngUnitCost);

        const [result] = await connection.execute(`
            INSERT INTO ng_disposals 
            (reference_no, disposal_type, source_type, source_id, source_warehouse_id, work_order_id, product_id, qty, ng_unit_cost, ng_total_value, reason, action_taken, processed_by, processed_date, status, notes, created_at, updated_at)
            VALUES (?, ?, 'Production', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURDATE(), 'Pending', ?, NOW(), NOW())
        `, [
            referenceNo, disposalType, production_output_id, originWh, resolvedWoId,
            product_id, ngQty, ngUnitCost, ngTotalValue, reason || null, action_taken,
            req.user?.name || req.user?.username || 'System', notes || null
        ]);

        const disposalId = result.insertId;

        if (action_taken === 'Sent_To_Crusher') {
            const internalTransferCtrl = require('./internalTransferController');
            const transferRef = await internalTransferCtrl.generateTransferReference(connection, 'PRC');

            const [transferResult] = await connection.execute(`
                INSERT INTO internal_transfers 
                (reference_no, transfer_type, from_warehouse_id, to_warehouse_id, source_document_id, source_reference, status, transferred_by, transfer_date, notes, created_at, updated_at)
                VALUES (?, 'PROD_TO_CRUSHER_NG', ?, 5, ?, ?, 'In_Transit', ?, CURDATE(), ?, NOW(), NOW())
            `, [
                transferRef, originWh, disposalId, referenceNo,
                req.user?.name || req.user?.username || 'System',
                `Transfer NG dari Produksi ke Crusher — ${reason || prodName}`
            ]);

            const transferId = transferResult.insertId;

            await connection.execute(`
                INSERT INTO internal_transfer_details 
                (transfer_id, product_id, qty_sent, unit, notes, created_at, updated_at)
                VALUES (?, ?, ?, 'Pcs', ?, NOW(), NOW())
            `, [transferId, product_id, ngQty, `NG dari WO: ${resolvedWoId || '-'}`]);

            await connection.execute(
                'UPDATE ng_disposals SET crusher_transfer_id = ?, status = "In_Progress" WHERE id = ?',
                [transferId, disposalId]
            );

            // Move NG stock from origin warehouse into Crusher warehouse (id=5) under NG condition
            await stockService.adjustWarehouseStock(connection, { productId: product_id, warehouseId: originWh, qty: -ngQty, condition: 'NG' });
            await stockService.adjustWarehouseStock(connection, { productId: product_id, warehouseId: 5, qty: ngQty, condition: 'NG', hpp: ngUnitCost });
        } else if (action_taken === 'Disposed') {
            await stockService.adjustWarehouseStock(connection, { productId: product_id, warehouseId: originWh, qty: -ngQty, condition: 'NG' });
            const journalId = await stockService.postNgDisposalJournal(connection, {
                disposalId,
                referenceNo,
                actionTaken: 'Disposed',
                sourceProductType: prodTypeStr,
                ngTotalValue,
                description: `Disposal NG Produksi ${prodName} (${referenceNo})`,
                userId: req.user?.id || 1
            });
            await connection.execute(
                'UPDATE ng_disposals SET status = "Completed", journal_id = ? WHERE id = ?',
                [journalId, disposalId]
            );
        }

        await connection.commit();
        return res.json({ success: true, message: 'Catatan NG disposal berhasil dibuat.', data: { id: disposalId, reference_no: referenceNo } });
    } catch (err) {
        await connection.rollback();
        console.error('createFromProduction error:', err);
        return res.status(500).json({ message: err.message });
    } finally {
        connection.release();
    }
};

// ============================================
// POST /api/ng-disposals/from-claim — Buat Disposal dari Customer Claim
// ============================================
exports.createFromClaim = async (req, res) => {
    const connection = await db.getConnection();
    try {
        await connection.beginTransaction();

        const { customer_claim_id, product_id, item_type, qty, reason, action_taken, notes } = req.body;

        if (!customer_claim_id || !product_id || !qty || !action_taken) {
            return res.status(400).json({ message: 'Harap isi semua field yang diperlukan.' });
        }

        let disposalType;
        if (item_type === 'WIP' && action_taken === 'Sent_To_Crusher') disposalType = 'WIP_Crusher';
        else if (item_type === 'WIP' && action_taken === 'Disposed') disposalType = 'WIP_Disposal';
        else if (item_type === 'Component') disposalType = 'Component_Disposal';
        else if (action_taken === 'Sent_To_Crusher') disposalType = 'FG_Crusher';
        else disposalType = 'Material_Disposal';

        const typeCodeMap = {
            'Sent_To_Crusher': 'CLC',
            'Disposed': 'CLD',
            'Returned_To_Vendor': 'CLV',
            'Rework': 'CLR',
            'Released_OK': 'CLO'
        };
        const typeCode = typeCodeMap[action_taken] || 'CLD';
        const referenceNo = await generateDisposalReference(connection, typeCode);

        const [claimRows] = await connection.execute('SELECT * FROM customer_claims WHERE id = ?', [customer_claim_id]);
        const [prodRows] = await connection.execute('SELECT product_type, product_name FROM products WHERE id = ?', [product_id]);
        const prodTypeStr = prodRows[0]?.product_type || item_type || '';
        const prodName = prodRows[0]?.product_name || `#${product_id}`;

        const ngQty = Number(qty);
        const originWh = 3; // FG Quarantine/NG
        const ngUnitCost = await stockService.resolveProductUnitCost(connection, product_id, originWh);
        const ngTotalValue = accountingService.round2(ngQty * ngUnitCost);
        const sourceCond = await resolveWarehouseNgAvailable(connection, product_id, originWh, 'Quarantine');

        const [result] = await connection.execute(`
            INSERT INTO ng_disposals 
            (reference_no, disposal_type, source_type, source_id, source_warehouse_id, work_order_id, product_id, qty, ng_unit_cost, ng_total_value, reason, action_taken, processed_by, processed_date, status, notes, created_at, updated_at)
            VALUES (?, ?, 'Customer_Claim', ?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, CURDATE(), 'Pending', ?, NOW(), NOW())
        `, [
            referenceNo, disposalType, customer_claim_id, originWh,
            product_id, ngQty, ngUnitCost, ngTotalValue, reason || null, action_taken,
            req.user?.name || req.user?.username || 'System', notes || null
        ]);

        const disposalId = result.insertId;

        if (action_taken === 'Sent_To_Crusher') {
            const internalTransferCtrl = require('./internalTransferController');
            const transferRef = await internalTransferCtrl.generateTransferReference(connection, 'CLC');

            const [transferResult] = await connection.execute(`
                INSERT INTO internal_transfers 
                (reference_no, transfer_type, from_warehouse_id, to_warehouse_id, source_document_id, source_reference, status, transferred_by, transfer_date, notes, created_at, updated_at)
                VALUES (?, 'CLAIM_WIP_TO_CRUSHER', 3, 5, ?, ?, 'In_Transit', ?, CURDATE(), ?, NOW(), NOW())
            `, [
                transferRef, disposalId, referenceNo,
                req.user?.name || req.user?.username || 'System',
                `Transfer WIP NG dari Claim ${claimRows[0]?.claim_code || '-'} ke Crusher`
            ]);

            const transferId = transferResult.insertId;

            await connection.execute(`
                INSERT INTO internal_transfer_details 
                (transfer_id, product_id, qty_sent, unit, notes, created_at, updated_at)
                VALUES (?, ?, ?, 'Pcs', ?, NOW(), NOW())
            `, [transferId, product_id, ngQty, `NG dari Claim: ${claimRows[0]?.claim_code || '-'}`]);

            await connection.execute(
                'UPDATE ng_disposals SET crusher_transfer_id = ?, status = "In_Progress" WHERE id = ?',
                [transferId, disposalId]
            );

            await stockService.adjustWarehouseStock(connection, { productId: product_id, warehouseId: originWh, qty: -ngQty, condition: sourceCond });
            await stockService.adjustWarehouseStock(connection, { productId: product_id, warehouseId: 5, qty: ngQty, condition: 'NG', hpp: ngUnitCost });
        } else if (action_taken === 'Disposed') {
            await stockService.adjustWarehouseStock(connection, { productId: product_id, warehouseId: originWh, qty: -ngQty, condition: sourceCond });
            const journalId = await stockService.postNgDisposalJournal(connection, {
                disposalId,
                referenceNo,
                actionTaken: 'Disposed',
                sourceProductType: prodTypeStr,
                ngTotalValue,
                description: `Disposal NG Customer Claim ${prodName} (${referenceNo})`,
                userId: req.user?.id || 1
            });
            await connection.execute(
                'UPDATE ng_disposals SET status = "Completed", journal_id = ? WHERE id = ?',
                [journalId, disposalId]
            );
        }

        await connection.commit();
        return res.json({ success: true, message: 'Catatan NG disposal dari claim berhasil dibuat.', data: { id: disposalId, reference_no: referenceNo } });
    } catch (err) {
        await connection.rollback();
        console.error('createFromClaim error:', err);
        return res.status(500).json({ message: err.message });
    } finally {
        connection.release();
    }
};

// ============================================
// POST /api/ng-disposals/from-warehouse — Lapor / Selesaikan NG dari Gudang / QC / Inventory
// ============================================
exports.createFromWarehouseNg = async (req, res) => {
    const connection = await db.getConnection();
    try {
        await connection.beginTransaction();

        const {
            product_id,
            source_warehouse_id = 2,
            source_type = 'QC_Gate',
            stock_condition = 'NG',
            qty,
            action_taken,
            reason,
            notes,
            regrind_product_id,
            qty_regrind_resin,
            destination_warehouse_id,
            deduct_from_ok_first = false
        } = req.body;

        const ngQty = Number(qty || 0);
        if (!product_id || ngQty <= 0 || !action_taken) {
            return res.status(400).json({ message: 'Produk, jumlah NG (> 0), dan tindakan penyelesaian wajib diisi.' });
        }

        const originWh = Number(source_warehouse_id || 2);
        const [prodRows] = await connection.execute('SELECT product_type, product_name FROM products WHERE id = ?', [product_id]);
        if (prodRows.length === 0) {
            return res.status(404).json({ message: 'Produk tidak ditemukan.' });
        }
        const prodTypeStr = prodRows[0].product_type || '';
        const prodName = prodRows[0].product_name;

        // If user reports newly discovered NG from OK stock, move OK -> selected NG condition first
        if (deduct_from_ok_first) {
            await stockService.adjustWarehouseStock(connection, { productId: product_id, warehouseId: originWh, qty: -ngQty, condition: 'OK' });
            await stockService.adjustWarehouseStock(connection, { productId: product_id, warehouseId: originWh, qty: ngQty, condition: stock_condition });
        }

        const effectiveCond = await resolveWarehouseNgAvailable(connection, product_id, originWh, stock_condition);
        const ngUnitCost = await stockService.resolveProductUnitCost(connection, product_id, originWh);
        const ngTotalValue = accountingService.round2(ngQty * ngUnitCost);

        const disposalType = action_taken === 'Sent_To_Crusher'
            ? (prodTypeStr.toLowerCase().includes('finished') ? 'FG_Crusher' : 'WIP_Crusher')
            : (action_taken === 'Disposed' ? 'Material_Disposal' : 'WIP_Rework');

        const typeCodeMap = { Sent_To_Crusher: 'CRS', Disposed: 'DIS', Returned_To_Vendor: 'VCL', Rework: 'RWK', Released_OK: 'REL' };
        const referenceNo = await generateDisposalReference(connection, typeCodeMap[action_taken] || 'NGW');

        const [result] = await connection.execute(`
            INSERT INTO ng_disposals
            (reference_no, disposal_type, source_type, source_id, source_warehouse_id, work_order_id, product_id, qty, ng_unit_cost, ng_total_value, reason, action_taken, processed_by, processed_date, status, notes, created_at, updated_at)
            VALUES (?, ?, ?, NULL, ?, NULL, ?, ?, ?, ?, ?, ?, ?, CURDATE(), 'Pending', ?, NOW(), NOW())
        `, [
            referenceNo, disposalType, source_type, originWh,
            product_id, ngQty, ngUnitCost, ngTotalValue,
            reason || 'Retur / Sortir NG Gudang & QC', action_taken,
            req.user?.name || req.user?.username || 'System', notes || null
        ]);

        const disposalId = result.insertId;

        if (action_taken === 'Sent_To_Crusher') {
            if (regrind_product_id && Number(qty_regrind_resin || 0) > 0) {
                // Immediate 1-step Crusher completion from Inventory
                const regrindQty = Number(qty_regrind_resin);
                const resolvedRegrindCost = await stockService.resolveProductUnitCost(connection, regrind_product_id, 1);
                const regrindUnitCost = resolvedRegrindCost > 0
                    ? resolvedRegrindCost
                    : accountingService.round2(ngTotalValue / regrindQty);
                const regrindTotalValue = accountingService.round2(regrindQty * regrindUnitCost);
                const yieldLoss = accountingService.round2(Math.max(0, ngTotalValue - regrindTotalValue));

                await stockService.adjustWarehouseStock(connection, { productId: product_id, warehouseId: originWh, qty: -ngQty, condition: effectiveCond });
                await stockService.adjustWarehouseStock(connection, { productId: regrind_product_id, warehouseId: 1, qty: regrindQty, condition: 'OK', hpp: regrindUnitCost });

                const journalId = await stockService.postNgDisposalJournal(connection, {
                    disposalId,
                    referenceNo,
                    actionTaken: 'Sent_To_Crusher',
                    sourceProductType: prodTypeStr,
                    ngTotalValue,
                    regrindTotalValue,
                    description: `Crusher ${prodName} (${ngQty}) -> Material Regrind (${regrindQty})`,
                    userId: req.user?.id || 1
                });

                await connection.execute(`
                    INSERT INTO crusher_logs
                    (production_output_id, component_product_id, qty_ng_component, ng_unit_cost, ng_total_value, action, qty_regrind_resin, regrind_unit_cost, regrind_total_value, yield_loss_value, journal_id, work_order_id, disposal_id, source_type, regrind_product_id, created_at, updated_at)
                    VALUES (NULL, ?, ?, ?, ?, 'Crushed and Returned to Matkom', ?, ?, ?, ?, ?, NULL, ?, ?, ?, NOW(), NOW())
                `, [
                    product_id, ngQty, ngUnitCost, ngTotalValue,
                    regrindQty, regrindUnitCost, regrindTotalValue, yieldLoss, journalId,
                    disposalId, source_type, regrind_product_id
                ]);

                await connection.execute(
                    `UPDATE ng_disposals
                     SET regrind_product_id = ?, qty_regrind_resin = ?, regrind_unit_cost = ?, regrind_total_value = ?, crusher_yield_loss_value = ?, journal_id = ?, status = 'Completed', updated_at = NOW()
                     WHERE id = ?`,
                    [regrind_product_id, regrindQty, regrindUnitCost, regrindTotalValue, yieldLoss, journalId, disposalId]
                );
            } else {
                // Move NG into Crusher warehouse (id=5) and mark In_Progress waiting for crusher yield entry
                await stockService.adjustWarehouseStock(connection, { productId: product_id, warehouseId: originWh, qty: -ngQty, condition: effectiveCond });
                await stockService.adjustWarehouseStock(connection, { productId: product_id, warehouseId: 5, qty: ngQty, condition: 'NG', hpp: ngUnitCost });
                await connection.execute('UPDATE ng_disposals SET status = "In_Progress", updated_at = NOW() WHERE id = ?', [disposalId]);
            }
        } else if (action_taken === 'Disposed') {
            await stockService.adjustWarehouseStock(connection, { productId: product_id, warehouseId: originWh, qty: -ngQty, condition: effectiveCond });
            const journalId = await stockService.postNgDisposalJournal(connection, {
                disposalId,
                referenceNo,
                actionTaken: 'Disposed',
                sourceProductType: prodTypeStr,
                ngTotalValue,
                description: `Disposal Barang NG ${prodName} (${referenceNo})`,
                userId: req.user?.id || 1
            });
            await connection.execute('UPDATE ng_disposals SET status = "Completed", journal_id = ?, updated_at = NOW() WHERE id = ?', [journalId, disposalId]);
        } else if (action_taken === 'Rework' || action_taken === 'Released_OK') {
            const destWh = Number(destination_warehouse_id || originWh || 2);
            await stockService.adjustWarehouseStock(connection, { productId: product_id, warehouseId: originWh, qty: -ngQty, condition: effectiveCond });
            await stockService.adjustWarehouseStock(connection, { productId: product_id, warehouseId: destWh, qty: ngQty, condition: 'OK', hpp: ngUnitCost });
            await connection.execute('UPDATE ng_disposals SET status = "Completed", updated_at = NOW() WHERE id = ?', [disposalId]);
        } else if (action_taken === 'Returned_To_Vendor') {
            await stockService.adjustWarehouseStock(connection, { productId: product_id, warehouseId: originWh, qty: -ngQty, condition: effectiveCond });
            const journalId = req.body.post_ap_journal ? await stockService.postNgDisposalJournal(connection, {
                disposalId,
                referenceNo,
                actionTaken: 'Returned_To_Vendor',
                sourceProductType: prodTypeStr,
                ngTotalValue,
                description: `Klaim / Retur Komponen Reject ke Supplier ${prodName} (${referenceNo})`,
                userId: req.user?.id || 1
            }) : null;
            await connection.execute('UPDATE ng_disposals SET status = "Completed", journal_id = ?, updated_at = NOW() WHERE id = ?', [journalId, disposalId]);
        }

        await connection.commit();
        return res.status(201).json({
            success: true,
            message: `Pengolahan NG (${referenceNo}) berhasil dicatat dan stok telah tersinkronisasi.`,
            data: { id: disposalId, reference_no: referenceNo }
        });
    } catch (err) {
        await connection.rollback();
        console.error('createFromWarehouseNg error:', err);
        return res.status(500).json({ message: err.message });
    } finally {
        connection.release();
    }
};

// ============================================
// POST /api/ng-disposals/:id/process — Proses NG (Crusher selesai / Rework / Rilis OK / Disposal)
// ============================================
exports.processDisposal = async (req, res) => {
    const connection = await db.getConnection();
    try {
        await connection.beginTransaction();

        const { id } = req.params;
        const {
            action_taken: overrideAction,
            regrind_product_id,
            qty_regrind_resin,
            regrind_unit_cost: suppliedRegrindCost,
            destination_warehouse_id,
            notes
        } = req.body;

        const [rows] = await connection.execute('SELECT * FROM ng_disposals WHERE id = ?', [id]);
        if (rows.length === 0) {
            return res.status(404).json({ message: 'Data disposal tidak ditemukan.' });
        }
        const disposal = rows[0];

        if (disposal.status === 'Completed') {
            return res.status(400).json({ message: 'Disposal ini sudah selesai diproses.' });
        }

        const effectiveAction = overrideAction || disposal.action_taken;
        const ngQty = Number(disposal.qty || 0);
        const originWh = Number(disposal.source_warehouse_id || (disposal.source_type === 'Customer_Claim' ? 3 : 2));

        const [prodRows] = await connection.execute('SELECT product_type, product_name FROM products WHERE id = ?', [disposal.product_id]);
        const prodTypeStr = prodRows[0]?.product_type || '';
        const prodName = prodRows[0]?.product_name || `#${disposal.product_id}`;

        const ngUnitCost = Number(disposal.ng_unit_cost || 0) > 0
            ? Number(disposal.ng_unit_cost)
            : await stockService.resolveProductUnitCost(connection, disposal.product_id, originWh);
        const ngTotalValue = Number(disposal.ng_total_value || 0) > 0
            ? Number(disposal.ng_total_value)
            : accountingService.round2(ngQty * ngUnitCost);

        // Determine where the NG stock currently sits before completion (Crusher WH 5 vs Origin WH)
        const [crusherNgRows] = await connection.execute(
            "SELECT COALESCE(SUM(qty_stock), 0) as qty FROM warehouse_stocks WHERE product_id = ? AND warehouse_id = 5 AND COALESCE(stock_condition, 'OK') = 'NG'",
            [disposal.product_id]
        );
        const hasCrusherStock = Number(crusherNgRows[0]?.qty || 0) >= ngQty && ngQty > 0;
        const deductWh = hasCrusherStock ? 5 : originWh;
        const deductCond = hasCrusherStock ? 'NG' : await resolveWarehouseNgAvailable(connection, disposal.product_id, originWh, 'NG');

        if (effectiveAction === 'Sent_To_Crusher') {
            if (!regrind_product_id || Number(qty_regrind_resin || 0) <= 0) {
                return res.status(400).json({ message: 'Pilih Material Hasil Crusher dan isi Qty Hasil Crusher (> 0).' });
            }

            const regrindQty = Number(qty_regrind_resin);
            const fallbackRegrindCost = await stockService.resolveProductUnitCost(connection, regrind_product_id, 1);
            const regrindUnitCost = Number(suppliedRegrindCost || 0) > 0
                ? Number(suppliedRegrindCost)
                : (fallbackRegrindCost > 0 ? fallbackRegrindCost : accountingService.round2(ngTotalValue / regrindQty));
            const regrindTotalValue = accountingService.round2(regrindQty * regrindUnitCost);
            const yieldLoss = accountingService.round2(Math.max(0, ngTotalValue - regrindTotalValue));

            // Deduct NG from Crusher WH (or origin warehouse)
            await stockService.adjustWarehouseStock(connection, { productId: disposal.product_id, warehouseId: deductWh, qty: -ngQty, condition: deductCond });

            // Add Crusher Regrind Material to MATKOM (warehouse_id=1) as Actual OK stock
            await stockService.adjustWarehouseStock(connection, { productId: regrind_product_id, warehouseId: 1, qty: regrindQty, condition: 'OK', hpp: regrindUnitCost });

            // Mark linked internal transfer as Received
            if (disposal.crusher_transfer_id) {
                await connection.execute(
                    'UPDATE internal_transfers SET status = "Received", received_by = ?, received_date = CURDATE(), updated_at = NOW() WHERE id = ?',
                    [req.user?.name || req.user?.username || 'System', disposal.crusher_transfer_id]
                );
            }

            // Post GL Accounting Journal
            const journalId = await stockService.postNgDisposalJournal(connection, {
                disposalId: disposal.id,
                referenceNo: disposal.reference_no,
                actionTaken: 'Sent_To_Crusher',
                sourceProductType: prodTypeStr,
                ngTotalValue,
                regrindTotalValue,
                description: `Crusher ${prodName} (${ngQty}) -> Material Crusher (${regrindQty})`,
                userId: req.user?.id || 1
            });

            await connection.execute(`
                INSERT INTO crusher_logs 
                (production_output_id, component_product_id, qty_ng_component, ng_unit_cost, ng_total_value, action, qty_regrind_resin, regrind_unit_cost, regrind_total_value, yield_loss_value, journal_id, work_order_id, disposal_id, source_type, regrind_product_id, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, 'Crushed and Returned to Matkom', ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW(), NOW())
            `, [
                (disposal.source_type === 'Production' || disposal.source_type === 'QC_Gate') ? disposal.source_id : null,
                disposal.product_id,
                ngQty,
                ngUnitCost,
                ngTotalValue,
                regrindQty,
                regrindUnitCost,
                regrindTotalValue,
                yieldLoss,
                journalId,
                disposal.work_order_id || null,
                disposal.id,
                disposal.source_type === 'Production' ? 'Production_NG' : (disposal.source_type === 'Customer_Claim' ? 'Customer_Claim' : 'QC_Gate'),
                regrind_product_id
            ]);

            await connection.execute(
                `UPDATE ng_disposals
                 SET action_taken = 'Sent_To_Crusher', regrind_product_id = ?, qty_regrind_resin = ?, ng_unit_cost = ?, ng_total_value = ?,
                     regrind_unit_cost = ?, regrind_total_value = ?, crusher_yield_loss_value = ?, journal_id = ?,
                     status = "Completed", notes = CONCAT(COALESCE(notes, ""), ?), updated_at = NOW()
                 WHERE id = ?`,
                [
                    regrind_product_id, regrindQty, ngUnitCost, ngTotalValue,
                    regrindUnitCost, regrindTotalValue, yieldLoss, journalId,
                    notes ? `\n${notes}` : '', disposal.id
                ]
            );

            // Propagate Crusher completion note back to linked manufacturing output
            if (disposal.source_id && (disposal.source_type === 'Production' || disposal.source_type === 'QC_Gate')) {
                await connection.execute(
                    `UPDATE production_outputs
                     SET notes = CONCAT(COALESCE(notes, ''), ?), updated_at = NOW()
                     WHERE id = ?`,
                    [`\n[${disposal.reference_no}] Selesai di Crusher (+${regrindQty} Material Regrind)`, disposal.source_id]
                );
            }
        } else if (effectiveAction === 'Rework' || effectiveAction === 'Released_OK') {
            const destWh = Number(destination_warehouse_id || (disposal.source_type === 'Customer_Claim' ? 3 : 2));
            await stockService.adjustWarehouseStock(connection, { productId: disposal.product_id, warehouseId: deductWh, qty: -ngQty, condition: deductCond });
            await stockService.adjustWarehouseStock(connection, { productId: disposal.product_id, warehouseId: destWh, qty: ngQty, condition: 'OK', hpp: ngUnitCost });

            await connection.execute(
                `UPDATE ng_disposals
                 SET action_taken = ?, ng_unit_cost = ?, ng_total_value = ?, status = "Completed",
                     notes = CONCAT(COALESCE(notes, ""), ?), updated_at = NOW()
                 WHERE id = ?`,
                [effectiveAction, ngUnitCost, ngTotalValue, notes ? `\n${notes}` : '', disposal.id]
            );

            // Propagate Rework / Released OK back to linked manufacturing output or customer claim if applicable
            if (disposal.source_id && (disposal.source_type === 'Production' || disposal.source_type === 'QC_Gate')) {
                await connection.execute(
                    `UPDATE production_outputs
                     SET status = CASE WHEN status IN ('PENDING_REPAIR', 'Rejected') THEN 'SFG_PENDING_QC' ELSE status END,
                         qty_ok = CASE WHEN status IN ('PENDING_REPAIR', 'Rejected') THEN qty_ok + ? ELSE qty_ok END,
                         qty_ng = CASE WHEN status IN ('PENDING_REPAIR', 'Rejected') THEN GREATEST(0, qty_ng - ?) ELSE qty_ng END,
                         notes = CONCAT(COALESCE(notes, ''), ?),
                         updated_at = NOW()
                     WHERE id = ?`,
                    [ngQty, ngQty, `\n[${disposal.reference_no}] Selesai ${effectiveAction} (${ngQty} OK)`, disposal.source_id]
                );
            } else if (disposal.source_id && disposal.source_type === 'Customer_Claim') {
                await connection.execute(
                    `UPDATE customer_claims SET status = 'RESOLVED', investigation_status = 'Completed', updated_at = NOW() WHERE id = ?`,
                    [disposal.source_id]
                );
            }
        } else {
            // Disposed or Returned_To_Vendor
            await stockService.adjustWarehouseStock(connection, { productId: disposal.product_id, warehouseId: deductWh, qty: -ngQty, condition: deductCond });

            let journalId = disposal.journal_id || null;
            if ((effectiveAction === 'Disposed' || (effectiveAction === 'Returned_To_Vendor' && req.body.post_ap_journal !== false)) && !journalId) {
                journalId = await stockService.postNgDisposalJournal(connection, {
                    disposalId: disposal.id,
                    referenceNo: disposal.reference_no,
                    actionTaken: effectiveAction,
                    sourceProductType: prodTypeStr,
                    ngTotalValue,
                    description: `${effectiveAction === 'Returned_To_Vendor' ? 'Klaim / Retur Vendor' : 'Disposal Barang NG'} ${prodName} (${disposal.reference_no})`,
                    userId: req.user?.id || 1
                });
            }

            if (effectiveAction === 'Returned_To_Vendor') {
                await connection.execute(
                    `UPDATE vendor_claims SET status = 'RETURNED_TO_VENDOR', updated_at = NOW() WHERE product_id = ? AND status = 'QUARANTINED'`,
                    [disposal.product_id]
                );
            }

            await connection.execute(
                `UPDATE ng_disposals
                 SET action_taken = ?, ng_unit_cost = ?, ng_total_value = ?, journal_id = ?,
                     status = "Completed", notes = CONCAT(COALESCE(notes, ""), ?), updated_at = NOW()
                 WHERE id = ?`,
                [effectiveAction, ngUnitCost, ngTotalValue, journalId, notes ? `\n${notes}` : '', disposal.id]
            );
        }

        await connection.commit();
        return res.json({ success: true, message: 'Proses NG disposal berhasil diselesaikan dan stok + jurnal diperbarui.' });
    } catch (err) {
        await connection.rollback();
        console.error('processDisposal error:', err);
        return res.status(500).json({ message: err.message });
    } finally {
        connection.release();
    }
};

// ============================================
// GET /api/ng-disposals/pending-crusher — List NG yang menunggu proses crusher
// ============================================
exports.getPendingCrusher = async (req, res) => {
    try {
        const [rows] = await db.query(`
            SELECT d.*, 
                   p.product_name, p.product_code, p.product_unit, p.product_type,
                   COALESCE(NULLIF(d.ng_unit_cost, 0), NULLIF(p.purchase_price, 0), p.product_price, 0) as effective_ng_unit_cost,
                   wo.reference as wo_reference,
                   t.reference_no as transfer_reference, t.status as transfer_status
            FROM ng_disposals d
            JOIN products p ON d.product_id = p.id
            LEFT JOIN work_orders wo ON d.work_order_id = wo.id
            LEFT JOIN internal_transfers t ON d.crusher_transfer_id = t.id
            WHERE d.action_taken = 'Sent_To_Crusher' AND d.status IN ('Pending', 'In_Progress')
            ORDER BY d.created_at DESC
        `);

        return res.json({ success: true, data: serialize(rows) });
    } catch (err) {
        console.error('getPendingCrusher error:', err);
        return res.status(500).json({ message: err.message });
    }
};

// ============================================
// GET /api/ng-disposals/summary — Summary statistics including Valuation
// ============================================
exports.getSummary = async (req, res) => {
    try {
        const [stats] = await db.query(`
            SELECT 
                COUNT(*) as total,
                SUM(CASE WHEN d.status = 'Pending' THEN 1 ELSE 0 END) as pending,
                SUM(CASE WHEN d.status = 'In_Progress' THEN 1 ELSE 0 END) as in_progress,
                SUM(CASE WHEN d.status = 'Completed' THEN 1 ELSE 0 END) as completed,
                SUM(CASE WHEN d.action_taken = 'Sent_To_Crusher' THEN 1 ELSE 0 END) as crusher_count,
                SUM(CASE WHEN d.action_taken = 'Disposed' THEN 1 ELSE 0 END) as disposed_count,
                SUM(CASE WHEN d.action_taken = 'Returned_To_Vendor' THEN 1 ELSE 0 END) as vendor_claim_count,
                SUM(CASE WHEN d.source_type = 'Production' THEN 1 ELSE 0 END) as from_production,
                SUM(CASE WHEN d.source_type = 'Customer_Claim' THEN 1 ELSE 0 END) as from_claim,
                COALESCE(SUM(d.qty), 0) as total_ng_qty,
                COALESCE(SUM(CASE WHEN COALESCE(d.ng_total_value, 0) > 0 THEN d.ng_total_value ELSE d.qty * COALESCE(NULLIF(p.purchase_price, 0), p.product_price, 0) END), 0) as total_ng_value,
                COALESCE(SUM(d.qty_regrind_resin), 0) as total_regrind_qty,
                COALESCE(SUM(d.regrind_total_value), 0) as total_regrind_value,
                COALESCE(SUM(d.crusher_yield_loss_value), 0) as total_yield_loss_value
            FROM ng_disposals d
            LEFT JOIN products p ON d.product_id = p.id
        `);

        return res.json({ success: true, data: serialize(stats[0]) });
    } catch (err) {
        console.error('getSummary error:', err);
        return res.status(500).json({ message: err.message });
    }
};

// ============================================
// GET /api/ng-disposals/regrind-products — List available regrind / crusher target materials
// ============================================
exports.getRegrindProducts = async (req, res) => {
    try {
        const [rows] = await db.query(`
            SELECT p.id, p.product_name, p.product_code, p.product_unit, p.product_type,
                   COALESCE(pu.buy_price, NULLIF(p.purchase_price, 0), p.product_price, 0) as unit_cost
            FROM products p
            LEFT JOIN product_units pu ON p.id = pu.product_id AND pu.level = 1
            WHERE p.product_type = 'Crusher'
               OR p.product_type = 'Raw Material'
               OR p.category_id = 18
               OR p.product_name LIKE '%Regrind%'
               OR p.product_name LIKE '%Crusher%'
            ORDER BY (p.product_type = 'Crusher') DESC, p.product_name ASC
        `);

        return res.json({ success: true, data: serialize(rows) });
    } catch (err) {
        console.error('getRegrindProducts error:', err);
        return res.status(500).json({ message: err.message });
    }
};

// ============================================
// GET /api/ng-disposals/available-production-ng — List production outputs with pending NG
// ============================================
exports.getAvailableProductionNg = async (req, res) => {
    try {
        const [rows] = await db.query(`
            SELECT po.id as production_output_id,
                   po.qty_ok, po.qty_ng, po.ng_type, po.ng_category, po.status as output_status, po.created_at,
                   pro.id as pro_id, pro.wo_id,
                   wo.reference as wo_reference,
                   COALESCE(p.id, wo_p.id) as product_id,
                   COALESCE(p.product_name, wo_p.product_name) as product_name,
                   COALESCE(p.product_code, wo_p.product_code) as product_code,
                   COALESCE(p.product_unit, wo_p.product_unit, 'Pcs') as product_unit,
                   COALESCE(p.product_type, wo_p.product_type) as product_type,
                   COALESCE(d.total_disposed, 0) as total_disposed,
                   (po.qty_ng - COALESCE(d.total_disposed, 0)) as remaining_ng
            FROM production_outputs po
            JOIN planning_produksi pro ON po.pro_id = pro.id
            LEFT JOIN products p ON pro.product_id = p.id
            LEFT JOIN work_orders wo ON pro.wo_id = wo.id
            LEFT JOIN products wo_p ON wo.parent_product_id = wo_p.id
            LEFT JOIN (
                SELECT source_id, SUM(qty) as total_disposed 
                FROM ng_disposals 
                WHERE source_type = 'Production'
                GROUP BY source_id
            ) d ON po.id = d.source_id
            WHERE po.qty_ng > 0
              AND (po.qty_ng - COALESCE(d.total_disposed, 0)) > 0
            ORDER BY po.id DESC
        `);
        return res.json({ success: true, data: serialize(rows) });
    } catch (err) {
        console.error('getAvailableProductionNg error:', err);
        return res.status(500).json({ message: err.message });
    }
};

// ============================================
// GET /api/ng-disposals/crusher-logs — List crusher logs with valuation
// ============================================
exports.getCrusherLogs = async (req, res) => {
    try {
        const [rows] = await db.query(`
            SELECT cl.*,
                   p.product_name as original_product_name, p.product_code as original_product_code, p.product_unit as original_product_unit, p.product_type as original_product_type,
                   rp.product_name as regrind_product_name, rp.product_code as regrind_product_code, rp.product_unit as regrind_product_unit,
                   wo.reference as wo_reference,
                   d.reference_no as disposal_reference, d.status as disposal_status
            FROM crusher_logs cl
            LEFT JOIN products p ON cl.component_product_id = p.id
            LEFT JOIN products rp ON COALESCE(cl.regrind_product_id, cl.component_product_id) = rp.id
            LEFT JOIN work_orders wo ON cl.work_order_id = wo.id
            LEFT JOIN ng_disposals d ON cl.disposal_id = d.id
            ORDER BY cl.id DESC
            LIMIT 100
        `);
        return res.json({ success: true, data: serialize(rows) });
    } catch (err) {
        console.error('getCrusherLogs error:', err);
        return res.status(500).json({ message: err.message });
    }
};
