const db = require('../config/db');
const accountingService = require('../services/accountingService');

const serialize = (data) => JSON.parse(JSON.stringify(data, (k, v) => (typeof v === 'bigint' ? v.toString() : v)));

exports.getSalesReport = async (req, res) => {
    try {
        const { start_date, end_date, customer_id } = req.query;
        const dateFilter = (col) => {
            let cond = '';
            const p = [];
            if (start_date) { cond += ` AND ${col} >= ?`; p.push(start_date); }
            if (end_date) { cond += ` AND ${col} <= ?`; p.push(end_date); }
            if (customer_id) { cond += ` AND customer_id = ?`; p.push(customer_id); }
            return { cond, p };
        };

        const d1 = dateFilter('t.date');
        const [directRows] = await db.query(
            `SELECT 'Penjualan Langsung' AS source, t.id, t.reference, DATE_FORMAT(t.date, '%Y-%m-%d') AS date, t.status,
                    c.customer_name, COALESCE(NULLIF(t.total_amount, 0), (SELECT COALESCE(SUM(d.sub_total),0) FROM penjualan_langsung_details d WHERE d.sales_id = t.id)) AS total_amount
             FROM penjualan_langsung t LEFT JOIN customers c ON t.customer_id = c.id WHERE 1=1 ${d1.cond}`,
            d1.p
        );
        const [sjRows] = await db.query(
            `SELECT 'Penjualan Via S.J.' AS source, t.id, t.reference, DATE_FORMAT(t.date, '%Y-%m-%d') AS date, t.status,
                    c.customer_name, COALESCE(NULLIF(t.total_amount, 0), (SELECT COALESCE(SUM(d.sub_total),0) FROM penjualan_via_sj_details d WHERE d.sales_id = t.id)) AS total_amount
             FROM penjualan_via_sj t LEFT JOIN customers c ON t.customer_id = c.id WHERE 1=1 ${d1.cond}`,
            d1.p
        );
        const [soRows] = await db.query(
            `SELECT 'Penjualan Via S.O.' AS source, t.id, t.reference, DATE_FORMAT(t.date, '%Y-%m-%d') AS date, t.status,
                    c.customer_name, COALESCE(NULLIF(t.total_amount, 0), (SELECT COALESCE(SUM(d.sub_total),0) FROM penjualan_via_so_details d WHERE d.sales_id = t.id)) AS total_amount
             FROM penjualan_via_so t LEFT JOIN customers c ON t.customer_id = c.id WHERE 1=1 ${d1.cond}`,
            d1.p
        );

        const dRet = dateFilter('r.return_date');
        const [retRows] = await db.query(
            `SELECT r.id, r.reference, DATE_FORMAT(r.return_date, '%Y-%m-%d') AS date, r.status, c.customer_name,
                    COALESCE(NULLIF(r.total_amount, 0), (SELECT COALESCE(SUM(d.sub_total),0) FROM retur_penjualan_details d WHERE d.retur_id = r.id)) AS total_amount
             FROM retur_penjualan r LEFT JOIN customers c ON r.customer_id = c.id WHERE 1=1 ${dRet.cond}`,
            dRet.p
        );

        const dRec = dateFilter('p.received_date');
        const [recRows] = await db.query(
            `SELECT COALESCE(SUM(p.amount_received), 0) AS total_received, COUNT(*) AS receipt_count FROM penerimaan_piutang p WHERE 1=1 ${dRec.cond}`,
            dRec.p
        );

        const transactions = [...directRows, ...sjRows, ...soRows].sort((a, b) => String(b.date).localeCompare(String(a.date)));
        const grossSales = accountingService.round2(transactions.reduce((s, r) => s + accountingService.toNum(r.total_amount), 0));
        const totalReturns = accountingService.round2(retRows.reduce((s, r) => s + accountingService.toNum(r.total_amount), 0));
        const netSales = accountingService.round2(grossSales - totalReturns);
        const totalCollected = accountingService.round2(recRows[0]?.total_received || 0);

        res.json({
            success: true,
            data: serialize({
                summary: {
                    transaction_count: transactions.length,
                    gross_sales: grossSales,
                    total_returns: totalReturns,
                    net_sales: netSales,
                    total_collected: totalCollected,
                    outstanding_ar: accountingService.round2(Math.max(0, netSales - totalCollected))
                },
                transactions,
                returns: retRows
            })
        });
    } catch (e) { res.status(500).json({ message: e.message }); }
};

exports.getStockReport = async (req, res) => {
    try {
        const { warehouse_id, category_id, search, condition } = req.query;
        let q = `
            SELECT ws.id, ws.product_id, ws.warehouse_id, ws.qty_stock, ws.hpp,
                   COALESCE(ws.stock_condition, 'OK') AS stock_condition,
                   p.product_code, p.product_name, p.product_unit, p.product_price, p.purchase_price, p.product_stock_alert,
                   w.name AS warehouse_name, w.code AS warehouse_code, w.short_name AS warehouse_short_name,
                   c.category_name, s.supplier_name
            FROM warehouse_stocks ws
            JOIN products p ON ws.product_id = p.id
            LEFT JOIN warehouses w ON ws.warehouse_id = w.id
            LEFT JOIN categories c ON p.category_id = c.id
            LEFT JOIN suppliers s ON ws.supplier_id = s.id
            WHERE 1=1
        `;
        const params = [];
        if (warehouse_id) { q += ` AND ws.warehouse_id = ?`; params.push(Number(warehouse_id)); }
        if (category_id) { q += ` AND p.category_id = ?`; params.push(Number(category_id)); }
        if (condition && condition !== 'all') { q += ` AND COALESCE(ws.stock_condition, 'OK') = ?`; params.push(condition); }
        if (search) { q += ` AND (p.product_code LIKE ? OR p.product_name LIKE ?)`; params.push(`%${search}%`, `%${search}%`); }
        q += ` ORDER BY w.name ASC, p.product_name ASC, (COALESCE(ws.stock_condition, 'OK') = 'OK') DESC`;

        const [rows] = await db.query(q, params);
        const items = rows.map(r => {
            const qty = accountingService.toNum(r.qty_stock);
            const unitCost = accountingService.toNum(r.hpp) || accountingService.toNum(r.purchase_price) || accountingService.toNum(r.product_price);
            const stockValue = accountingService.round2(qty * unitCost);
            return { ...r, qty_stock: qty, unit_cost: unitCost, stock_value: stockValue };
        });

        const okItems = items.filter(r => (r.stock_condition || 'OK') === 'OK');
        const ngItems = items.filter(r => r.stock_condition === 'NG' || r.stock_condition === 'Quarantine');

        const totalQty = accountingService.round2(okItems.reduce((s, r) => s + r.qty_stock, 0));
        const totalValue = accountingService.round2(okItems.reduce((s, r) => s + r.stock_value, 0));
        const totalNgQty = accountingService.round2(ngItems.reduce((s, r) => s + r.qty_stock, 0));
        const totalNgValue = accountingService.round2(ngItems.reduce((s, r) => s + r.stock_value, 0));
        const lowStockCount = okItems.filter(r => r.qty_stock <= accountingService.toNum(r.product_stock_alert)).length;

        const byWarehouseMap = new Map();
        for (const r of items) {
            const key = r.warehouse_name || 'Gudang Utama';
            if (!byWarehouseMap.has(key)) byWarehouseMap.set(key, { warehouse_name: key, sku_count: 0, total_qty: 0, total_value: 0, total_ng_qty: 0, total_ng_value: 0 });
            const w = byWarehouseMap.get(key);
            w.sku_count += 1;
            if ((r.stock_condition || 'OK') === 'OK') {
                w.total_qty = accountingService.round2(w.total_qty + r.qty_stock);
                w.total_value = accountingService.round2(w.total_value + r.stock_value);
            } else {
                w.total_ng_qty = accountingService.round2(w.total_ng_qty + r.qty_stock);
                w.total_ng_value = accountingService.round2(w.total_ng_value + r.stock_value);
            }
        }

        res.json({
            success: true,
            data: serialize({
                summary: {
                    total_sku: items.length,
                    total_qty: totalQty,
                    total_value: totalValue,
                    total_ng_qty: totalNgQty,
                    total_ng_value: totalNgValue,
                    low_stock_count: lowStockCount
                },
                by_warehouse: Array.from(byWarehouseMap.values()),
                items
            })
        });
    } catch (e) { res.status(500).json({ message: e.message }); }
};

exports.getFinancialOverview = async (req, res) => {
    try {
        const { start_date, end_date, department_id, cost_center_id } = req.query;
        const [pnl, balanceSheet, trialBalance, cashFlow, ratios] = await Promise.all([
            accountingService.getProfitAndLoss(db, { startDate: start_date, endDate: end_date, departmentId: department_id, costCenterId: cost_center_id }),
            accountingService.getBalanceSheet(db, { asOfDate: end_date }),
            accountingService.getTrialBalance(db, { startDate: start_date, endDate: end_date, includeZero: false }),
            accountingService.getCashFlow(db, { startDate: start_date, endDate: end_date }),
            accountingService.getFinancialRatiosReport(db, { startDate: start_date, endDate: end_date })
        ]);
        res.json({
            success: true,
            data: serialize({ profit_loss: pnl, balance_sheet: balanceSheet, trial_balance: trialBalance, cash_flow: cashFlow, ratios })
        });
    } catch (e) { res.status(500).json({ message: e.message }); }
};
