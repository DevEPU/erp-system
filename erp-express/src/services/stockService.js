const accountingService = require('./accountingService');

/**
 * Resolve unit cost (HPP) of a product safely across warehouse_stocks, product_units, and products.
 */
async function resolveProductUnitCost(connection, productId, warehouseId = null) {
    if (!productId) return 0;

    if (warehouseId) {
        const [wsWh] = await connection.execute(
            `SELECT hpp FROM warehouse_stocks
             WHERE product_id = ? AND warehouse_id = ? AND COALESCE(stock_condition, 'OK') = 'OK' AND hpp > 0
             ORDER BY id DESC LIMIT 1`,
            [productId, warehouseId]
        );
        if (wsWh.length > 0 && Number(wsWh[0].hpp) > 0) {
            return Number(wsWh[0].hpp);
        }
    }

    const [wsAny] = await connection.execute(
        `SELECT hpp FROM warehouse_stocks
         WHERE product_id = ? AND hpp > 0
         ORDER BY (COALESCE(stock_condition, 'OK') = 'OK') DESC, id DESC LIMIT 1`,
        [productId]
    );
    if (wsAny.length > 0 && Number(wsAny[0].hpp) > 0) {
        return Number(wsAny[0].hpp);
    }

    const [prodRows] = await connection.execute(
        `SELECT p.purchase_price, p.product_price, pu.buy_price as buy_price_l1
         FROM products p
         LEFT JOIN product_units pu ON p.id = pu.product_id AND pu.level = 1
         WHERE p.id = ? LIMIT 1`,
        [productId]
    );
    if (prodRows.length === 0) return 0;
    const p = prodRows[0];
    return Number(p.buy_price_l1 || p.purchase_price || p.product_price || 0);
}

/**
 * Sync product_locations.stock (per warehouse, OK stock preferred or total) and
 * products.product_quantity (= sum of Actual 'OK' stock across all warehouses).
 */
async function syncProductLocationsAndQuantity(connection, productId, warehouseId = null) {
    if (!productId) return;

    if (warehouseId) {
        const [whSums] = await connection.execute(
            `SELECT COALESCE(SUM(CASE WHEN COALESCE(stock_condition, 'OK') = 'OK' THEN qty_stock ELSE 0 END), 0) as ok_stock
             FROM warehouse_stocks
             WHERE product_id = ? AND warehouse_id = ?`,
            [productId, warehouseId]
        );
        const okWhStock = Number(whSums[0]?.ok_stock || 0);

        const [locRows] = await connection.execute(
            'SELECT id FROM product_locations WHERE product_id = ? AND warehouse_id = ? LIMIT 1',
            [productId, warehouseId]
        );
        if (locRows.length > 0) {
            await connection.execute(
                'UPDATE product_locations SET stock = ?, updated_at = NOW() WHERE id = ?',
                [okWhStock, locRows[0].id]
            );
        } else {
            await connection.execute(
                'INSERT INTO product_locations (product_id, warehouse_id, aisle, stock, created_at, updated_at) VALUES (?, ?, "A1", ?, NOW(), NOW())',
                [productId, warehouseId, okWhStock]
            );
        }
    }

    // Keep products.product_quantity reflecting Actual ('OK') stock across all warehouses
    await connection.execute(
        `UPDATE products
         SET product_quantity = (
             SELECT COALESCE(SUM(qty_stock), 0)
             FROM warehouse_stocks
             WHERE product_id = ? AND COALESCE(stock_condition, 'OK') = 'OK'
         ), updated_at = NOW()
         WHERE id = ?`,
        [productId, productId]
    );
}

/**
 * Condition-aware adjustment on warehouse_stocks + synchronized product_locations + products.product_quantity.
 * Ensures OK stock operations never touch NG/Hold/Quarantine stock rows and vice versa.
 */
async function adjustWarehouseStock(connection, {
    productId,
    warehouseId,
    qty,
    condition = 'OK',
    supplierId = null,
    hpp = null
}) {
    const qtyVal = Number(qty || 0);
    if (!productId || !warehouseId || qtyVal === 0) return;

    const cond = condition || 'OK';
    let wsQuery = `SELECT id, qty_stock, hpp FROM warehouse_stocks
                   WHERE product_id = ? AND warehouse_id = ? AND COALESCE(stock_condition, 'OK') = ?`;
    const wsParams = [productId, warehouseId, cond];

    if (supplierId !== null && supplierId !== undefined) {
        wsQuery += ' AND supplier_id = ?';
        wsParams.push(supplierId);
    } else {
        wsQuery += ' AND (supplier_id IS NULL OR supplier_id = 0)';
    }
    wsQuery += ' ORDER BY id ASC LIMIT 1';

    let [wsRows] = await connection.execute(wsQuery, wsParams);

    // Fallback when deducting without explicit supplierId: pick row with available qty in same warehouse+condition
    if (wsRows.length === 0 && supplierId === null && qtyVal < 0) {
        const [fallbackRows] = await connection.execute(
            `SELECT id, qty_stock, hpp FROM warehouse_stocks
             WHERE product_id = ? AND warehouse_id = ? AND COALESCE(stock_condition, 'OK') = ? AND qty_stock > 0
             ORDER BY qty_stock DESC, id ASC LIMIT 1`,
            [productId, warehouseId, cond]
        );
        wsRows = fallbackRows;
    }

    if (wsRows.length > 0) {
        const row = wsRows[0];
        if (hpp !== null && Number(hpp) > 0 && qtyVal > 0 && cond === 'OK') {
            const oldQty = Math.max(0, Number(row.qty_stock || 0));
            const oldHpp = Number(row.hpp || 0);
            const newQty = oldQty + qtyVal;
            const weightedHpp = newQty > 0 ? ((oldQty * oldHpp) + (qtyVal * Number(hpp))) / newQty : Number(hpp);
            await connection.execute(
                'UPDATE warehouse_stocks SET qty_stock = GREATEST(0, qty_stock + ?), hpp = ?, updated_at = NOW() WHERE id = ?',
                [qtyVal, accountingService.round2(weightedHpp), row.id]
            );
        } else {
            await connection.execute(
                'UPDATE warehouse_stocks SET qty_stock = GREATEST(0, qty_stock + ?), updated_at = NOW() WHERE id = ?',
                [qtyVal, row.id]
            );
        }
    } else if (qtyVal > 0) {
        const resolvedHpp = (hpp !== null && Number(hpp) > 0) ? Number(hpp) : await resolveProductUnitCost(connection, productId, warehouseId);
        await connection.execute(
            `INSERT INTO warehouse_stocks (product_id, warehouse_id, supplier_id, qty_stock, hpp, stock_condition, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, NOW(), NOW())`,
            [productId, warehouseId, supplierId || null, Math.max(0, qtyVal), resolvedHpp, cond]
        );
    }

    await syncProductLocationsAndQuantity(connection, productId, warehouseId);
}

/**
 * Post balanced GL journal for Crusher conversion or NG Disposal.
 */
async function postNgDisposalJournal(connection, {
    disposalId = null,
    referenceNo,
    date,
    actionTaken,
    sourceProductType,
    ngTotalValue,
    regrindTotalValue = 0,
    description,
    userId = 1
}) {
    const ngVal = accountingService.round2(ngTotalValue);
    const regrindVal = accountingService.round2(regrindTotalValue);
    if (ngVal <= 0 && regrindVal <= 0) return null;

    // Resolve COA IDs cleanly using accountingService.resolveCoaId(conn, preferredId, mappingKey, fallbackCode)
    let sourceInvCode = '11400';
    let sourceMappingKey = 'persediaan_barang';
    const pt = String(sourceProductType || '').toLowerCase();
    if (pt.includes('finished')) {
        sourceInvCode = '11420';
        sourceMappingKey = 'persediaan_fg';
    } else if (pt.includes('wip') || pt.includes('work in progress')) {
        sourceInvCode = '11410';
        sourceMappingKey = null;
    }

    const sourceInvCoa = await accountingService.resolveCoaId(connection, null, sourceMappingKey, sourceInvCode);
    const regrindInvCoa = await accountingService.resolveCoaId(connection, null, null, '11400')
        || await accountingService.resolveCoaId(connection, null, 'persediaan_barang', '11200');
    const lossCoa = await accountingService.resolveCoaId(connection, null, 'selisih_stok', '51100');

    if (!sourceInvCoa || !lossCoa) return null;

    const lines = [];

    if (actionTaken === 'Sent_To_Crusher') {
        if (regrindVal > 0 && regrindInvCoa) {
            lines.push({
                account_id: regrindInvCoa,
                debit: regrindVal,
                credit: 0,
                description: `Material Hasil Crusher (${referenceNo})`
            });
        }
        const diff = accountingService.round2(ngVal - regrindVal);
        if (diff > 0) {
            lines.push({
                account_id: lossCoa,
                debit: diff,
                credit: 0,
                description: `Selisih Nilai / Yield Loss Crusher (${referenceNo})`
            });
        } else if (diff < 0) {
            lines.push({
                account_id: lossCoa,
                debit: 0,
                credit: Math.abs(diff),
                description: `Surplus Pemulihan Material Crusher (${referenceNo})`
            });
        }
        if (ngVal > 0) {
            lines.push({
                account_id: sourceInvCoa,
                debit: 0,
                credit: ngVal,
                description: `Pengurangan Persediaan Barang NG (${referenceNo})`
            });
        }
    } else if (actionTaken === 'Disposed') {
        lines.push({
            account_id: lossCoa,
            debit: ngVal,
            credit: 0,
            description: `Kerugian Disposal Barang NG (${referenceNo})`
        });
        lines.push({
            account_id: sourceInvCoa,
            debit: 0,
            credit: ngVal,
            description: `Penghapusan Persediaan Barang NG (${referenceNo})`
        });
    } else if (actionTaken === 'Returned_To_Vendor') {
        const apCoa = await accountingService.resolveCoaId(connection, null, 'hutang_dagang', '21100');
        if (!apCoa) return null;
        lines.push({
            account_id: apCoa,
            debit: ngVal,
            credit: 0,
            description: `Klaim / Retur Komponen Reject ke Supplier (${referenceNo})`
        });
        lines.push({
            account_id: sourceInvCoa,
            debit: 0,
            credit: ngVal,
            description: `Pengurangan Persediaan Karantina Retur Supplier (${referenceNo})`
        });
    } else {
        return null;
    }

    if (lines.length < 2) return null;

    const posted = await accountingService.postJournal(connection, {
        reference: `JRN-${referenceNo}`,
        date: date || new Date(),
        description: description || `Penyelesaian NG (${referenceNo})`,
        sourceType: 'ng_disposal',
        sourceId: disposalId || null,
        journalType: 'AUTO_NG_CRUSHER',
        lines,
        createdBy: userId
    });
    return posted?.journalId || null;
}

async function generateNgReference(connection, typeCode = 'MFG') {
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

/**
 * Create a synchronized NG disposal record + warehouse NG/Hold/Quarantine stock entry
 * (and optional immediate Crusher conversion + GL journal) for manufacturing & QC Gate events.
 */
async function createLinkedNgRecord(connection, {
    productId,
    warehouseId = 2,
    qty,
    condition = 'NG',
    sourceType = 'Production',
    sourceId = null,
    workOrderId = null,
    actionTaken = 'Sent_To_Crusher',
    reason = null,
    notes = null,
    processedBy = 'System',
    userId = 1,
    supplierId = null,
    addStockToWarehouse = true,
    autoCrush = false,
    regrindProductId = null,
    qtyRegrindResin = 0
}) {
    const ngQty = Number(qty || 0);
    if (!productId || ngQty <= 0) return null;

    const [prodRows] = await connection.execute(
        'SELECT product_type, product_name, product_code FROM products WHERE id = ?',
        [productId]
    );
    const prodTypeStr = prodRows[0]?.product_type || '';
    const prodName = prodRows[0]?.product_name || `#${productId}`;

    const ngUnitCost = await resolveProductUnitCost(connection, productId, warehouseId);
    const ngTotalValue = accountingService.round2(ngQty * ngUnitCost);

    const ptLower = String(prodTypeStr).toLowerCase();
    let disposalType = 'WIP_Crusher';
    if (actionTaken === 'Rework') {
        disposalType = 'WIP_Rework';
    } else if (actionTaken === 'Disposed') {
        disposalType = ptLower.includes('finished')
            ? 'FG_Disposal'
            : ((ptLower.includes('wip') || ptLower.includes('progress')) ? 'WIP_Disposal' : 'Material_Disposal');
    } else if (actionTaken === 'Returned_To_Vendor') {
        disposalType = 'Component_Disposal';
    } else if (ptLower.includes('finished')) {
        disposalType = 'FG_Crusher';
    }

    const typeCodeMap = {
        Sent_To_Crusher: sourceType === 'QC_Gate' ? 'QCR' : 'MFG',
        Rework: 'RWK',
        Disposed: 'DIS',
        Returned_To_Vendor: 'VCL'
    };
    const referenceNo = await generateNgReference(connection, typeCodeMap[actionTaken] || 'MFG');

    const isImmediateCrush = Boolean(
        autoCrush && actionTaken === 'Sent_To_Crusher' && regrindProductId && Number(qtyRegrindResin || 0) > 0
    );
    const initialStatus = isImmediateCrush ? 'Completed' : (actionTaken === 'Rework' ? 'In_Progress' : 'Pending');

    const [res] = await connection.execute(`
        INSERT INTO ng_disposals
        (reference_no, disposal_type, source_type, source_id, source_warehouse_id, work_order_id, product_id, qty, ng_unit_cost, ng_total_value, reason, action_taken, processed_by, processed_date, status, notes, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURDATE(), ?, ?, NOW(), NOW())
    `, [
        referenceNo,
        disposalType,
        sourceType,
        sourceId,
        warehouseId,
        workOrderId,
        productId,
        ngQty,
        ngUnitCost,
        ngTotalValue,
        reason,
        actionTaken,
        processedBy,
        initialStatus,
        notes
    ]);

    const disposalId = res.insertId;
    let journalId = null;

    if (isImmediateCrush) {
        const regrindQty = Number(qtyRegrindResin);
        const resolvedRegrindCost = await resolveProductUnitCost(connection, regrindProductId, 1);
        const regrindUnitCost = resolvedRegrindCost > 0
            ? resolvedRegrindCost
            : accountingService.round2(ngTotalValue / regrindQty);
        const regrindTotalValue = accountingService.round2(regrindQty * regrindUnitCost);
        const yieldLoss = accountingService.round2(Math.max(0, ngTotalValue - regrindTotalValue));

        await adjustWarehouseStock(connection, {
            productId: regrindProductId,
            warehouseId: 1,
            qty: regrindQty,
            condition: 'OK',
            hpp: regrindUnitCost
        });

        journalId = await postNgDisposalJournal(connection, {
            disposalId,
            referenceNo,
            actionTaken: 'Sent_To_Crusher',
            sourceProductType: prodTypeStr,
            ngTotalValue,
            regrindTotalValue,
            description: `Crusher ${prodName} (${ngQty}) -> Material Crusher (${regrindQty})`,
            userId
        });

        await connection.execute(`
            INSERT INTO crusher_logs
            (production_output_id, component_product_id, qty_ng_component, ng_unit_cost, ng_total_value, action, qty_regrind_resin, regrind_unit_cost, regrind_total_value, yield_loss_value, journal_id, work_order_id, disposal_id, source_type, regrind_product_id, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW(), NOW())
        `, [
            (sourceType === 'Production' || sourceType === 'QC_Gate') ? sourceId : null,
            productId,
            ngQty,
            ngUnitCost,
            ngTotalValue,
            sourceType === 'QC_Gate' ? 'Crushed and Returned to Matkom (QC Gate)' : 'Crushed and Returned to Matkom (Production)',
            regrindQty,
            regrindUnitCost,
            regrindTotalValue,
            yieldLoss,
            journalId,
            workOrderId,
            disposalId,
            sourceType === 'QC_Gate' ? 'QC_Gate' : 'Production_NG',
            regrindProductId
        ]);

        await connection.execute(
            `UPDATE ng_disposals
             SET regrind_product_id = ?, qty_regrind_resin = ?, regrind_unit_cost = ?, regrind_total_value = ?, crusher_yield_loss_value = ?, journal_id = ?, updated_at = NOW()
             WHERE id = ?`,
            [regrindProductId, regrindQty, regrindUnitCost, regrindTotalValue, yieldLoss, journalId, disposalId]
        );
    } else if (addStockToWarehouse) {
        await adjustWarehouseStock(connection, {
            productId,
            warehouseId,
            qty: ngQty,
            condition,
            supplierId,
            hpp: ngUnitCost
        });
    }

    return { disposalId, referenceNo, journalId, ngUnitCost, ngTotalValue, status: initialStatus };
}

/**
 * Post balanced GL journal when SFG/WIP is received into WHFG (Finished Goods).
 */
async function postWipToFgJournal(connection, {
    outputId,
    referenceNo,
    totalValue,
    description,
    userId = 1
}) {
    const val = accountingService.round2(totalValue);
    if (val <= 0) return null;

    const fgCoa = await accountingService.resolveCoaId(connection, null, 'persediaan_fg', '11420');
    const wipCoa = await accountingService.resolveCoaId(connection, null, null, '11410')
        || await accountingService.resolveCoaId(connection, null, 'persediaan_barang', '11200');
    if (!fgCoa || !wipCoa || fgCoa === wipCoa) return null;

    const posted = await accountingService.postJournal(connection, {
        reference: `JRN-FG-${referenceNo}`,
        date: new Date(),
        description: description || `Penerimaan SFG ke WHFG (${referenceNo})`,
        sourceType: 'production_fg_receive',
        sourceId: outputId || null,
        journalType: 'AUTO_FG_RECEIVE',
        lines: [
            { account_id: fgCoa, debit: val, credit: 0, description: `Masuk Persediaan FG WHFG (${referenceNo})` },
            { account_id: wipCoa, debit: 0, credit: val, description: `Keluar Persediaan WIP/SFG Produksi (${referenceNo})` }
        ],
        createdBy: userId
    });
    return posted?.journalId || null;
}

module.exports = {
    resolveProductUnitCost,
    syncProductLocationsAndQuantity,
    adjustWarehouseStock,
    postNgDisposalJournal,
    postWipToFgJournal,
    createLinkedNgRecord
};
