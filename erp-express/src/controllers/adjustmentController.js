const db = require('../config/db');
const accountingService = require('../services/accountingService');
const stockService = require('../services/stockService');

// Utility for BigInt serialization
const serialize = (data) => {
    if (!data) return data;
    const transform = (obj) => {
        if (obj === null || typeof obj !== 'object') return obj;
        if (Array.isArray(obj)) return obj.map(transform);
        const newObj = {};
        for (const [k, v] of Object.entries(obj)) {
            if (typeof v === 'bigint') newObj[k] = v.toString();
            else if (v instanceof Date) {
                const Y = v.getFullYear(), M = String(v.getMonth()+1).padStart(2,'0'), D = String(v.getDate()).padStart(2,'0');
                newObj[k] = `${Y}-${M}-${D}`;
            } else if (typeof v === 'object') newObj[k] = transform(v);
            else newObj[k] = v;
        }
        return newObj;
    };
    return transform(data);
};

exports.generateADJReference = async function (connection) {
    const now = new Date();
    const year  = now.getFullYear().toString().slice(-2);
    const month = String(now.getMonth()+1).padStart(2,'0');
    const prefix = `ADJ/MAT-EPU/${year}/${month}/`;
    const globalYearPrefix = `ADJ/MAT-EPU/${year}/%`;
    
    const [latest] = await connection.execute(
        'SELECT reference FROM adjustments WHERE reference LIKE ? ORDER BY id DESC LIMIT 1',
        [globalYearPrefix]
    );
    
    let sequence = 1;
    if (latest.length > 0) {
        const lastRef = latest[0].reference;
        const parts = lastRef.split('/');
        const lastSeqStr = parts[parts.length - 1];
        if (lastSeqStr.length === 4 && !isNaN(parseInt(lastSeqStr))) {
            sequence = parseInt(lastSeqStr) + 1;
        } else {
            sequence = 1;
        }
    }
    return `${prefix}${String(sequence).padStart(4, '0')}`;
};

exports.getAdjustments = async (req, res) => {
    try {
        const { search } = req.query;
        let query = `
            SELECT adj.* 
            FROM adjustments adj
        `;
        let params = [];
        if (search) {
            query += ' WHERE adj.reference LIKE ? OR adj.note LIKE ?';
            params.push(`%${search}%`, `%${search}%`);
        }
        query += ' ORDER BY adj.id DESC';
        const [rows] = await db.query(query, params);
        return res.json({ success: true, data: serialize(rows) });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

exports.getAdjustmentDetail = async (req, res) => {
    try {
        const { id } = req.params;
        const [adjRows] = await db.execute(`
            SELECT adj.* 
            FROM adjustments adj
            WHERE adj.id = ?`, [id]);
        
        if (adjRows.length === 0) return res.status(404).json({ message: 'Adjustment not found' });
        
        const adj = adjRows[0];

        // Fetch detail items
        const [details] = await db.execute(`
            SELECT ap.*, p.product_name, p.product_code, p.product_unit
            FROM adjusted_products ap
            JOIN products p ON ap.product_id = p.id
            WHERE ap.adjustment_id = ?`, [id]);

        return res.json({
            success: true,
            data: serialize({
                ...adj,
                details
            })
        });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

exports.createAdjustment = async (req, res) => {
    const connection = await db.getConnection();
    try {
        await connection.beginTransaction();
        const { date, note, items, warehouse_id, coa_id } = req.body;
        const defaultWhId = Number(warehouse_id || 1);

        const reference = await exports.generateADJReference(connection);

        const [adjResult] = await connection.execute(
            `INSERT INTO adjustments (reference, date, note, coa_id, created_at, updated_at)
             VALUES (?, ?, ?, ?, NOW(), NOW())`,
            [reference, date || new Date(), note || '', coa_id || null]
        );
        const adjustmentId = adjResult.insertId;
        let netValueDelta = 0;

        if (items && items.length > 0) {
            for (const item of items) {
                const targetWhId = Number(item.warehouse_id || defaultWhId);

                await connection.execute(
                    `INSERT INTO adjusted_products (adjustment_id, product_id, quantity, type, created_at, updated_at)
                     VALUES (?, ?, ?, ?, NOW(), NOW())`,
                    [adjustmentId, item.product_id, item.quantity, item.type]
                );

                // Fetch product information (supplier, category, price)
                const [prodRows] = await connection.execute(
                    `SELECT p.id, p.supplier_id, p.category_id, p.product_price, ps.supplier_id as ps_supplier_id 
                     FROM products p 
                     LEFT JOIN product_suppliers ps ON p.id = ps.product_id 
                     WHERE p.id = ? LIMIT 1`,
                    [item.product_id]
                );

                const productInfo = prodRows[0] || {};
                const targetSupplierId = item.supplier_id !== undefined
                    ? item.supplier_id
                    : (productInfo.supplier_id || productInfo.ps_supplier_id || null);

                const qtyVal = Number(item.quantity);
                const difference = item.type === 'addition' ? qtyVal : -qtyVal;
                const unitPrice = Number(item.unit_cost || productInfo.product_price || 0);
                netValueDelta += difference * unitPrice;

                const cond = item.stock_condition || 'OK';
                await stockService.adjustWarehouseStock(connection, {
                    productId: item.product_id,
                    warehouseId: targetWhId,
                    qty: difference,
                    condition: cond,
                    supplierId: targetSupplierId,
                    hpp: unitPrice > 0 ? unitPrice : null
                });
            }
        }

        // GL INTEGRATION: Penyesuaian Stok Otomatis
        const absDelta = accountingService.round2(Math.abs(netValueDelta));
        if (absDelta > 0) {
            const invCoa = await accountingService.resolveCoaId(connection, null, 'persediaan_barang', '11200');
            const varCoa = await accountingService.resolveCoaId(connection, coa_id, 'selisih_stok', '51100');
            const jLines = netValueDelta > 0
                ? [
                    { account_id: invCoa, debit: absDelta, credit: 0, description: `Penambahan Nilai Persediaan ${reference}` },
                    { account_id: varCoa, debit: 0, credit: absDelta, description: `Selisih Lebih Penyesuaian Stok ${reference}` }
                ]
                : [
                    { account_id: varCoa, debit: absDelta, credit: 0, description: `Selisih Kurang Penyesuaian Stok ${reference}` },
                    { account_id: invCoa, debit: 0, credit: absDelta, description: `Pengurangan Nilai Persediaan ${reference}` }
                ];
            const posted = await accountingService.postJournal(connection, {
                reference: `JV/${reference}`,
                date: date || new Date(),
                description: `Penyesuaian Stok ${reference} - ${note || ''}`,
                sourceType: 'adjustments',
                sourceId: adjustmentId,
                journalType: 'AUTO',
                lines: jLines
            });
            await connection.execute(`UPDATE adjustments SET journal_id = ? WHERE id = ?`, [posted?.journalId || null, adjustmentId]);
        }

        await connection.commit();
        return res.status(201).json({ success: true, message: 'Stock adjustment created successfully', id: adjustmentId, reference });
    } catch (error) {
        await connection.rollback();
        res.status(500).json({ message: error.message });
    } finally {
        connection.release();
    }
};
