const db = require('../config/db');

// Utility function for BigInt serialization
const serialize = (data) => JSON.parse(JSON.stringify(data, (key, value) =>
    typeof value === 'bigint' ? value.toString() : value
));

exports.totalBudgetPurchase = async (req, res) => {
    try {
        const month = req.query.month || new Date().getMonth() + 1;
        const year = req.query.year || new Date().getFullYear();

        const [[{ approved_budget }]] = await db.execute(`
            SELECT SUM(grandtotal) as approved_budget 
            FROM master_budget 
            WHERE LOWER(status) = "approved" 
            AND MONTH(periode_awal) = ? 
            AND YEAR(periode_awal) = ?
        `, [month, year]);

        const [[{ purchases }]] = await db.execute(`
            SELECT SUM(pd.sub_total) as purchases 
            FROM purchase_details pd
            JOIN purchases p ON pd.purchase_id = p.id
            WHERE LOWER(p.status) = "approved" 
            AND MONTH(p.date) = ? 
            AND YEAR(p.date) = ?
            AND pd.is_asset = 0
        `, [month, year]);

        const [[{ total_assets }]] = await db.execute(`
            SELECT SUM(pd.sub_total) as total_assets 
            FROM purchase_details pd
            JOIN purchases p ON pd.purchase_id = p.id
            WHERE LOWER(p.status) = "approved" 
            AND MONTH(p.date) = ? 
            AND YEAR(p.date) = ?
            AND pd.is_asset = 1
        `, [month, year]);

        const [[{ pending_purchases }]] = await db.execute(`
            SELECT SUM(total_amount) as pending_purchases 
            FROM purchases 
            WHERE LOWER(status) = "pending" 
            AND MONTH(date) = ? 
            AND YEAR(date) = ?
        `, [month, year]);

        const remaining_budget = (parseFloat(approved_budget) || 0) - (parseFloat(purchases) || 0);

        return res.json(serialize({
            approved_budget: approved_budget || 0,
            purchases: purchases || 0,
            remaining_budget: remaining_budget,
            total_assets: total_assets || 0,
            pending_purchases: pending_purchases || 0,
            currency: 'IDR'
        }));
    } catch (error) { 
        console.error(error);
        res.status(500).json({ message: error.message }); 
    }
};

exports.targetVsPurchaseChart = async (req, res) => {
    try {
        const year = req.query.year || new Date().getFullYear();
        
        const labels = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
        const targetAmounts = [];
        const limit065s = [];
        const mandatoryPurchases = [];
        const othersPurchases = [];
        const assetPurchases = [];

        for (let month = 1; month <= 12; month++) {
            const [[{ targetAmount }]] = await db.execute(`
                SELECT SUM(target_amount) as targetAmount 
                FROM target_sales 
                WHERE year = ? AND month = ? AND LOWER(status) = "approved"
            `, [year, month]);

            const [details] = await db.execute(`
                SELECT pd.*, pr.product_name, pr.is_mandatory
                FROM purchase_details pd
                JOIN purchases p_ref ON pd.purchase_id = p_ref.id
                LEFT JOIN products pr ON pd.product_id = pr.id
                WHERE LOWER(p_ref.status) = "approved"
                AND YEAR(p_ref.date) = ?
                AND MONTH(p_ref.date) = ?
            `, [year, month]);

            const tAmt = parseFloat(targetAmount) || 0;
            targetAmounts.push(tAmt);
            limit065s.push(tAmt * 0.0065);

            let mntAmt = 0, othAmt = 0, astAmt = 0;
            details.forEach(d => {
                const sub = parseFloat(d.sub_total) || 0;
                if (d.is_asset) {
                    astAmt += sub;
                } else if (d.is_mandatory) {
                    mntAmt += sub;
                } else {
                    othAmt += sub;
                }
            });

            mandatoryPurchases.push(mntAmt);
            othersPurchases.push(othAmt);
            assetPurchases.push(astAmt);
        }

        return res.json(serialize({
            labels,
            targetAmounts,
            limit065s,
            mandatoryPurchases,
            othersPurchases,
            assetPurchases
        }));
    } catch (error) { res.status(500).json({ message: error.message }); }
};

exports.budgetPurchasesChart = async (req, res) => {
    try {
        const month = req.query.month || new Date().getMonth() + 1;
        const year = req.query.year || new Date().getFullYear();
        const department_id = req.query.department_id !== 'null' ? req.query.department_id : null;

        const daysInMonth = new Date(year, month, 0).getDate();
        const labels = Array.from({length: daysInMonth}, (_, i) => i + 1);
        const approvedBudgets = [];
        const approvedNonAssetPurchases = [];
        const approvedAssetPurchases = [];

        // Total approved budget for this period
        let budgetQuery = 'SELECT SUM(grandtotal) as total FROM master_budget WHERE LOWER(status) = "approved" AND MONTH(periode_awal) = ? AND YEAR(periode_awal) = ?';
        let budgetParams = [month, year];
        if (department_id) {
            budgetQuery += ' AND department_id = ?';
            budgetParams.push(department_id);
        }
        const [[{ total: totalBudget }]] = await db.execute(budgetQuery, budgetParams);

        let cumulativeNonAsset = 0;
        let cumulativeAsset = 0;

        for (let day = 1; day <= daysInMonth; day++) {
            const baseCond = `
                JOIN purchases p ON pd.purchase_id = p.id
                LEFT JOIN products pr ON pd.product_id = pr.id
                WHERE LOWER(p.status) = "approved"
                AND MONTH(p.date) = ? AND YEAR(p.date) = ? AND DAY(p.date) = ?
            `;
            const dayParams = [month, year, day];

            // ASSET: pd.is_asset=1 OR (pd.is_asset is null/0 tapi product.is_asset=1)
            let assetQuery = `
                SELECT SUM(pd.sub_total) as daily_asset
                FROM purchase_details pd
                ${baseCond}
                AND (pd.is_asset = 1 OR pr.is_asset = 1)
            `;
            let assetParams = [...dayParams];
            if (department_id) { assetQuery += ' AND p.department_id = ?'; assetParams.push(department_id); }
            const [[{ daily_asset }]] = await db.execute(assetQuery, assetParams);

            // NON-ASSET: keduanya bukan asset
            let nonAssetQuery = `
                SELECT SUM(pd.sub_total) as daily_non_asset
                FROM purchase_details pd
                ${baseCond}
                AND (pd.is_asset = 0 OR pd.is_asset IS NULL)
                AND (pr.is_asset = 0 OR pr.is_asset IS NULL)
            `;
            let nonAssetParams = [...dayParams];
            if (department_id) { nonAssetQuery += ' AND p.department_id = ?'; nonAssetParams.push(department_id); }
            const [[{ daily_non_asset }]] = await db.execute(nonAssetQuery, nonAssetParams);

            cumulativeNonAsset += parseFloat(daily_non_asset) || 0;
            cumulativeAsset    += parseFloat(daily_asset) || 0;

            approvedNonAssetPurchases.push(cumulativeNonAsset);
            approvedAssetPurchases.push(cumulativeAsset);
            // Sisa budget hanya dikurangi pembelian non-asset
            approvedBudgets.push(Math.max((parseFloat(totalBudget) || 0) - cumulativeNonAsset, 0));
        }

        return res.json(serialize({
            labels,
            approvedBudgets,
            approvedPurchases: approvedNonAssetPurchases,
            approvedNonAssetPurchases,
            approvedAssetPurchases
        }));
    } catch (error) { res.status(500).json({ message: error.message }); }
};



exports.budgetByDepartmentChart = async (req, res) => {
    try {
        const month = req.query.month || new Date().getMonth() + 1;
        const year = req.query.year || new Date().getFullYear();

        const [rows] = await db.execute(`
            SELECT d.department_name as name, SUM(mb.grandtotal) as value 
            FROM master_budget mb 
            JOIN departments d ON mb.department_id = d.id 
            WHERE mb.status = "approved" 
            AND MONTH(mb.periode_awal) = ?
            AND YEAR(mb.periode_awal) = ?
            GROUP BY d.id, d.department_name
        `, [month, year]);
        
        return res.json(serialize({
            labels: rows.map(r => r.name),
            data: rows.map(r => r.value)
        }));
    } catch (error) { res.status(500).json({ message: error.message }); }
};

exports.budgetByCategoryChart = async (req, res) => {
    try {
        const month = req.query.month || new Date().getMonth() + 1;
        const year = req.query.year || new Date().getFullYear();
        const department_id = req.query.department_id !== 'null' ? req.query.department_id : null;

        let query = `
            SELECT bd.category_name as name, SUM(bd.budget) as value 
            FROM budget_details bd 
            JOIN master_budget mb ON bd.master_budget_id = mb.id 
            WHERE mb.status = "approved" 
            AND MONTH(mb.periode_awal) = ?
            AND YEAR(mb.periode_awal) = ?
        `;
        let params = [month, year];

        if (department_id) {
            query += ' AND mb.department_id = ?';
            params.push(department_id);
        }

        query += ' GROUP BY bd.category_id, bd.category_name';
        const [rows] = await db.execute(query, params);

        return res.json(serialize({
            labels: rows.map(r => r.name),
            data: rows.map(r => r.value)
        }));
    } catch (error) { res.status(500).json({ message: error.message }); }
};

exports.pendingPurchasesList = async (req, res) => {
    try {
        const department_id = req.query.department_id !== 'null' ? req.query.department_id : null;
        
        // 1. Fetch base purchases
        let query = `
            SELECT p.*, d.department_name, d.department_code, u.name as user_name 
            FROM purchases p 
            LEFT JOIN departments d ON p.department_id = d.id 
            LEFT JOIN users u ON p.users_id = u.id 
            WHERE p.status = 'pending'
        `;
        let params = [];

        if (department_id) {
            query += ' AND p.department_id = ?';
            params.push(department_id);
        }

        query += ' ORDER BY p.date DESC LIMIT 10';
        const [rows] = await db.execute(query, params);

        if (rows.length === 0) return res.json([]);

        // 2. Fetch Details, Master Budget & Allocations for each purchase
        const enrichedRows = await Promise.all(rows.map(async (p) => {
            // Get Purchase Details
            const [details] = await db.execute(`
                SELECT pd.*, pr.product_name, pr.product_code, pr.product_unit, pr.is_asset, pr.is_mandatory
                FROM purchase_details pd
                LEFT JOIN products pr ON pd.product_id = pr.id
                WHERE pd.purchase_id = ?
            `, [p.id]);

            // Get Master Budget Info
            let masterBudget = null;
            if (p.source_master_budget_id) {
                const [mbRows] = await db.execute(`
                    SELECT mb.*, d.department_name, d.department_code
                    FROM master_budget mb
                    LEFT JOIN departments d ON mb.department_id = d.id
                    WHERE mb.id = ?
                `, [p.source_master_budget_id]);
                if (mbRows.length > 0) {
                    masterBudget = {
                        ...mbRows[0],
                        department: {
                            id: mbRows[0].department_id,
                            department_name: mbRows[0].department_name,
                            department_code: mbRows[0].department_code
                        }
                    };
                }
            }

            // Get Allocations (Borrowing)
            const [allocations] = await db.execute(`
                SELECT pa.*, mb.no_budgeting as master_reference, bd.category_name as source_category_name
                FROM purchase_budget_allocations pa
                LEFT JOIN master_budget mb ON pa.source_master_budget_id = mb.id
                LEFT JOIN budget_details bd ON pa.source_budget_detail_id = bd.id
                WHERE pa.purchase_id = ?
            `, [p.id]);

            return {
                ...p,
                department: {
                    id: p.department_id,
                    department_name: p.department_name,
                    department_code: p.department_code
                },
                user: {
                    id: p.users_id,
                    name: p.user_name
                },
                purchase_details: details,
                master_budget: masterBudget,
                allocations: allocations
            };
        }));

        return res.json(serialize(enrichedRows));
    } catch (error) { 
        console.error('pendingPurchasesList Error:', error);
        res.status(500).json({ message: error.message }); 
    }
};

exports.supplierProcurementStats = async (req, res) => {
    try {
        const [[{ active_suppliers }]] = await db.execute(`SELECT COUNT(*) as active_suppliers FROM suppliers WHERE is_active = 1`);
        const [[{ active_pos }]] = await db.execute(`SELECT COUNT(*) as active_pos FROM purchase_orders WHERE is_closed = 0 AND LOWER(COALESCE(status, '')) != 'cancelled'`);
        const [[{ todays_receipts }]] = await db.execute(`SELECT COUNT(*) as todays_receipts FROM goods_receipts WHERE DATE(date) = CURDATE()`);
        const [[{ pending_invoices }]] = await db.execute(`SELECT COUNT(*) as pending_invoices FROM purchase_invoices WHERE LOWER(COALESCE(status, '')) IN ('unpaid', 'pending', 'partial')`);
        const [[{ pending_prs }]] = await db.execute(`SELECT COUNT(*) as pending_prs FROM purchases WHERE LOWER(COALESCE(status, '')) = 'pending'`);
        const [[{ total_hutang }]] = await db.execute(`SELECT COALESCE(SUM(due_amount), 0) as total_hutang FROM purchase_invoices WHERE LOWER(COALESCE(status, '')) IN ('unpaid', 'pending', 'partial')`);
        const [[{ open_pr_ret }]] = await db.execute(`SELECT COUNT(*) as open_pr_ret FROM purchase_returns WHERE LOWER(COALESCE(status, '')) IN ('pending', '') OR status IS NULL`);
        const [[{ open_vendor_claims }]] = await db.execute(`SELECT COUNT(*) as open_vendor_claims FROM vendor_claims WHERE UPPER(COALESCE(status, '')) IN ('QUARANTINED', 'PENDING', 'IN_PROGRESS')`);
        const [[{ open_vendor_ng }]] = await db.execute(`SELECT COUNT(*) as open_vendor_ng FROM ng_disposals WHERE source_type = 'Vendor_Claim' AND status != 'Completed'`);
        const active_returns = Number(open_pr_ret || 0) + Number(open_vendor_claims || 0) + Number(open_vendor_ng || 0);
        const [[{ monthly_spend }]] = await db.execute(`SELECT COALESCE(SUM(total_amount), 0) as monthly_spend FROM purchase_invoices WHERE MONTH(date) = MONTH(CURDATE()) AND YEAR(date) = YEAR(CURDATE()) AND LOWER(COALESCE(status, '')) != 'cancelled'`);

        return res.json(serialize({
            active_suppliers,
            active_pos,
            todays_receipts,
            pending_invoices,
            pending_prs,
            total_hutang,
            active_returns,
            open_vendor_claims,
            monthly_spend
        }));
    } catch (error) { 
        console.error('supplierProcurementStats Error:', error);
        res.status(500).json({ message: error.message }); 
    }
};

exports.inventoryStats = async (req, res) => {
    try {
        const [[{ total_products }]] = await db.execute(`
            SELECT 
                (SELECT COUNT(*) FROM product_suppliers) + 
                (SELECT COUNT(*) FROM products p WHERE NOT EXISTS (SELECT 1 FROM product_suppliers ps WHERE ps.product_id = p.id)) 
                AS total_products
        `);
        const [[{ total_categories }]] = await db.execute(`SELECT COUNT(*) as total_categories FROM categories`);
        const [[{ total_warehouses }]] = await db.execute(`SELECT COUNT(*) as total_warehouses FROM warehouses WHERE is_active = 1`);
        const [[{ low_stock }]] = await db.execute(`SELECT COUNT(*) as low_stock FROM product_locations WHERE stock <= min_qty AND min_qty > 0`);

        const [[{ gr_today }]] = await db.execute(`SELECT COUNT(*) as gr_today FROM goods_receipts WHERE DATE(date) = CURDATE()`);
        const [[{ fg_today }]] = await db.execute(`SELECT COUNT(*) as fg_today FROM production_outputs WHERE status = 'Received_FG' AND DATE(updated_at) = CURDATE()`);
        const [[{ crusher_today }]] = await db.execute(`SELECT COUNT(*) as crusher_today FROM crusher_logs WHERE DATE(created_at) = CURDATE()`);
        const stock_in_today = Number(gr_today || 0) + Number(fg_today || 0) + Number(crusher_today || 0);

        const [[{ sj_today }]] = await db.execute(`SELECT COUNT(*) as sj_today FROM surat_jalan WHERE DATE(delivery_date) = CURDATE() AND LOWER(COALESCE(status, '')) != 'cancelled'`);
        const [[{ mi_today }]] = await db.execute(`SELECT COUNT(*) as mi_today FROM material_issuances WHERE DATE(date) = CURDATE() AND LOWER(COALESCE(status, '')) != 'cancelled'`);
        const [[{ sales_today }]] = await db.execute(`SELECT COUNT(*) as sales_today FROM sales WHERE DATE(date) = CURDATE() AND LOWER(COALESCE(status, '')) != 'cancelled'`);
        const stock_out_today = Number(sj_today || 0) + Number(mi_today || 0) + Number(sales_today || 0);

        const [[{ adjustments_this_month }]] = await db.execute(`SELECT COUNT(*) as adjustments_this_month FROM adjustments WHERE MONTH(date) = MONTH(CURDATE()) AND YEAR(date) = YEAR(CURDATE())`);

        // Real-time stock value separated by OK vs NG/Hold/Quarantine from warehouse_stocks
        const [[stockAgg]] = await db.execute(`
            SELECT
                COALESCE(SUM(CASE WHEN COALESCE(ws.stock_condition, 'OK') = 'OK' THEN ws.qty_stock ELSE 0 END), 0) AS total_ok_qty,
                COALESCE(SUM(CASE WHEN ws.stock_condition IN ('NG', 'Hold', 'Quarantine') THEN ws.qty_stock ELSE 0 END), 0) AS total_ng_qty,
                COALESCE(SUM(CASE WHEN COALESCE(ws.stock_condition, 'OK') = 'OK' THEN ws.qty_stock * COALESCE(NULLIF(ws.hpp, 0), p.product_price, 0) ELSE 0 END), 0) AS ok_stock_value,
                COALESCE(SUM(CASE WHEN ws.stock_condition IN ('NG', 'Hold', 'Quarantine') THEN ws.qty_stock * COALESCE(NULLIF(ws.hpp, 0), p.product_price, 0) ELSE 0 END), 0) AS total_ng_value
            FROM warehouse_stocks ws
            JOIN products p ON ws.product_id = p.id
            WHERE ws.qty_stock > 0
        `);
        const [[{ pending_ng_disposals }]] = await db.execute(`SELECT COUNT(*) as pending_ng_disposals FROM ng_disposals WHERE status != 'Completed'`);

        return res.json(serialize({
            total_products,
            total_categories,
            total_warehouses,
            low_stock,
            stock_in_today,
            stock_out_today,
            adjustments_this_month,
            total_stock_value: stockAgg?.ok_stock_value || 0,
            total_ok_qty: stockAgg?.total_ok_qty || 0,
            total_ng_qty: stockAgg?.total_ng_qty || 0,
            total_ng_value: stockAgg?.total_ng_value || 0,
            pending_ng_disposals
        }));
    } catch (error) { 
        console.error('inventoryStats Error:', error);
        res.status(500).json({ message: error.message }); 
    }
};

exports.salesStats = async (req, res) => {
    try {
        const [[{ total_customers }]] = await db.execute(`SELECT COUNT(*) as total_customers FROM customers`);
        const [[{ active_quotations }]] = await db.execute(`SELECT COUNT(*) as active_quotations FROM customer_forecasts`);

        const [[{ legacy_today }]] = await db.execute(`SELECT COUNT(*) as legacy_today FROM sales WHERE DATE(date) = CURDATE() AND LOWER(COALESCE(status, '')) != 'cancelled'`);
        const [[{ pvsj_today }]] = await db.execute(`SELECT COUNT(*) as pvsj_today FROM penjualan_via_sj WHERE DATE(date) = CURDATE() AND LOWER(COALESCE(status, '')) != 'cancelled'`);
        const [[{ pvso_today }]] = await db.execute(`SELECT COUNT(*) as pvso_today FROM penjualan_via_so WHERE DATE(date) = CURDATE() AND LOWER(COALESCE(status, '')) != 'cancelled'`);
        const [[{ pvl_today }]] = await db.execute(`SELECT COUNT(*) as pvl_today FROM penjualan_langsung WHERE DATE(date) = CURDATE() AND LOWER(COALESCE(status, '')) != 'cancelled'`);
        const total_sales_today = Number(legacy_today || 0) + Number(pvsj_today || 0) + Number(pvso_today || 0) + Number(pvl_today || 0);

        const [[{ leg_unpaid, leg_piutang }]] = await db.execute(`SELECT COUNT(*) as leg_unpaid, COALESCE(SUM(due_amount), 0) as leg_piutang FROM sales WHERE LOWER(COALESCE(payment_status, '')) IN ('unpaid', 'partial')`);
        const [[{ pvsj_unpaid, pvsj_piutang }]] = await db.execute(`SELECT COUNT(*) as pvsj_unpaid, COALESCE(SUM(total_amount), 0) as pvsj_piutang FROM penjualan_via_sj WHERE LOWER(COALESCE(status, '')) IN ('unpaid', 'partial', 'pending')`);
        const [[{ pvso_unpaid, pvso_piutang }]] = await db.execute(`SELECT COUNT(*) as pvso_unpaid, COALESCE(SUM(total_amount), 0) as pvso_piutang FROM penjualan_via_so WHERE LOWER(COALESCE(status, '')) IN ('unpaid', 'partial', 'pending')`);
        const [[{ pvl_unpaid, pvl_piutang }]] = await db.execute(`SELECT COUNT(*) as pvl_unpaid, COALESCE(SUM(total_amount), 0) as pvl_piutang FROM penjualan_langsung WHERE LOWER(COALESCE(status, '')) IN ('unpaid', 'partial', 'pending')`);

        const unpaid_invoices = Number(leg_unpaid || 0) + Number(pvsj_unpaid || 0) + Number(pvso_unpaid || 0) + Number(pvl_unpaid || 0);
        const total_piutang = Number(leg_piutang || 0) + Number(pvsj_piutang || 0) + Number(pvso_piutang || 0) + Number(pvl_piutang || 0);

        const [[{ leg_rev }]] = await db.execute(`SELECT COALESCE(SUM(total_amount), 0) as leg_rev FROM sales WHERE MONTH(date) = MONTH(CURDATE()) AND YEAR(date) = YEAR(CURDATE()) AND LOWER(COALESCE(status, '')) != 'cancelled'`);
        const [[{ pvsj_rev }]] = await db.execute(`SELECT COALESCE(SUM(total_amount), 0) as pvsj_rev FROM penjualan_via_sj WHERE MONTH(date) = MONTH(CURDATE()) AND YEAR(date) = YEAR(CURDATE()) AND LOWER(COALESCE(status, '')) != 'cancelled'`);
        const [[{ pvso_rev }]] = await db.execute(`SELECT COALESCE(SUM(total_amount), 0) as pvso_rev FROM penjualan_via_so WHERE MONTH(date) = MONTH(CURDATE()) AND YEAR(date) = YEAR(CURDATE()) AND LOWER(COALESCE(status, '')) != 'cancelled'`);
        const [[{ pvl_rev }]] = await db.execute(`SELECT COALESCE(SUM(total_amount), 0) as pvl_rev FROM penjualan_langsung WHERE MONTH(date) = MONTH(CURDATE()) AND YEAR(date) = YEAR(CURDATE()) AND LOWER(COALESCE(status, '')) != 'cancelled'`);
        const monthly_revenue = Number(leg_rev || 0) + Number(pvsj_rev || 0) + Number(pvso_rev || 0) + Number(pvl_rev || 0);

        const [[{ monthly_target }]] = await db.execute(`SELECT COALESCE(SUM(target_amount), 0) as monthly_target FROM target_sales WHERE month = MONTH(CURDATE()) AND year = YEAR(CURDATE()) AND LOWER(status) = 'approved'`);

        const [[{ sr_cnt }]] = await db.execute(`SELECT COUNT(*) as sr_cnt FROM sale_returns WHERE LOWER(COALESCE(status, '')) = 'pending' OR status IS NULL OR status = ''`);
        const [[{ rp_cnt }]] = await db.execute(`SELECT COUNT(*) as rp_cnt FROM retur_penjualan WHERE LOWER(COALESCE(status, '')) IN ('pending', 'open', '') OR status IS NULL`);
        const [[{ rsj_cnt }]] = await db.execute(`SELECT COUNT(*) as rsj_cnt FROM retur_surat_jalan WHERE LOWER(COALESCE(status, '')) IN ('pending', 'open', '') OR status IS NULL`);
        const [[{ cc_cnt }]] = await db.execute(`SELECT COUNT(*) as cc_cnt FROM customer_claims WHERE investigation_status != 'Completed'`);
        const active_returns = Number(sr_cnt || 0) + Number(rp_cnt || 0) + Number(rsj_cnt || 0) + Number(cc_cnt || 0);

        return res.json(serialize({
            total_customers,
            active_quotations,
            total_sales_today,
            unpaid_invoices,
            total_piutang,
            monthly_revenue,
            monthly_target,
            active_returns
        }));
    } catch (error) { 
        console.error('salesStats Error:', error);
        res.status(500).json({ message: error.message }); 
    }
};

exports.manufacturingStats = async (req, res) => {
    try {
        const [[{ total_products }]] = await db.execute(`SELECT COUNT(*) as total_products FROM products`);
        const [[{ raw_materials }]] = await db.execute(`SELECT COUNT(*) as raw_materials FROM products WHERE product_type = 'Raw Material'`);
        const [[{ bom_products }]] = await db.execute(`SELECT COUNT(*) as bom_products FROM products WHERE bom_code IS NOT NULL AND bom_code != ''`);
        const [[{ open_pos }]] = await db.execute(`SELECT COUNT(*) as open_pos FROM purchase_orders WHERE is_closed = 0 AND LOWER(COALESCE(status, '')) != 'cancelled'`);
        const [[{ gr_this_month }]] = await db.execute(`SELECT COUNT(*) as gr_this_month FROM goods_receipts WHERE MONTH(date) = MONTH(CURDATE()) AND YEAR(date) = YEAR(CURDATE())`);
        const [[{ low_stock_materials }]] = await db.execute(`
            SELECT COUNT(*) as low_stock_materials 
            FROM product_locations pl 
            JOIN products p ON pl.product_id = p.id 
            WHERE pl.stock <= pl.min_qty AND pl.min_qty > 0
        `);
        const [[{ material_spend }]] = await db.execute(`SELECT COALESCE(SUM(total_amount), 0) as material_spend FROM purchase_orders WHERE MONTH(date) = MONTH(CURDATE()) AND YEAR(date) = YEAR(CURDATE()) AND LOWER(status) = 'approved'`);
        const [[{ active_suppliers }]] = await db.execute(`SELECT COUNT(*) as active_suppliers FROM suppliers WHERE is_active = 1`);

        // Live Manufacturing & QC Gate & Crusher telemetry
        const [[{ active_wos }]] = await db.execute(`SELECT COUNT(*) as active_wos FROM work_orders WHERE LOWER(COALESCE(status, '')) NOT IN ('completed', 'closed', 'cancelled')`);
        const [[{ qc_gate_pending }]] = await db.execute(`SELECT COUNT(*) as qc_gate_pending FROM production_outputs WHERE status IN ('Pending_QC', 'QC_Verified')`);
        const [[{ ng_disposal_pending }]] = await db.execute(`SELECT COUNT(*) as ng_disposal_pending FROM ng_disposals WHERE status != 'Completed'`);
        const [[{ crusher_total_kg }]] = await db.execute(`SELECT COALESCE(SUM(qty_regrind_resin), 0) as crusher_total_kg FROM crusher_logs`);
        const [[{ fg_ok_this_month }]] = await db.execute(`SELECT COALESCE(SUM(qty_ok), 0) as fg_ok_this_month FROM production_outputs WHERE status = 'Received_FG' AND MONTH(updated_at) = MONTH(CURDATE()) AND YEAR(updated_at) = YEAR(CURDATE())`);
        const [[{ ng_this_month }]] = await db.execute(`SELECT COALESCE(SUM(qty_ng), 0) as ng_this_month FROM production_outputs WHERE MONTH(created_at) = MONTH(CURDATE()) AND YEAR(created_at) = YEAR(CURDATE())`);

        return res.json(serialize({
            total_products,
            raw_materials,
            bom_products,
            open_pos,
            gr_this_month,
            low_stock_materials,
            material_spend,
            active_suppliers,
            active_wos,
            qc_gate_pending,
            ng_disposal_pending,
            crusher_total_kg,
            fg_ok_this_month,
            ng_this_month
        }));
    } catch (error) { 
        console.error('manufacturingStats Error:', error);
        res.status(500).json({ message: error.message }); 
    }
};

exports.kasBankStats = async (req, res) => {
    try {
        const [[balances]] = await db.execute(`
            SELECT
                COALESCE(SUM(CASE WHEN account_type = 'Cash' THEN current_balance ELSE 0 END), 0) AS saldo_kas,
                COALESCE(SUM(CASE WHEN account_type = 'Bank' THEN current_balance ELSE 0 END), 0) AS saldo_bank,
                COUNT(*) AS total_accounts
            FROM bank_accounts
            WHERE status = 'Active'
        `);
        const [accounts] = await db.execute(`
            SELECT id, code, name, account_type, account_number, current_balance
            FROM bank_accounts
            WHERE status = 'Active'
            ORDER BY account_type ASC, name ASC
        `);
        const [[todayTx]] = await db.execute(`
            SELECT
                COALESCE(SUM(CASE WHEN transaction_type = 'IN' THEN amount ELSE 0 END), 0) AS penerimaan_hari_ini,
                COALESCE(SUM(CASE WHEN transaction_type = 'OUT' THEN amount ELSE 0 END), 0) AS pengeluaran_hari_ini,
                COALESCE(SUM(CASE WHEN transaction_type = 'TRANSFER' THEN amount ELSE 0 END), 0) AS transfer_hari_ini
            FROM cash_transactions
            WHERE DATE(date) = CURDATE() AND COALESCE(status, 'Posted') != 'Cancelled'
        `);
        const [[monthTx]] = await db.execute(`
            SELECT
                COALESCE(SUM(CASE WHEN transaction_type = 'IN' THEN amount ELSE 0 END), 0) AS penerimaan_bulan_ini,
                COALESCE(SUM(CASE WHEN transaction_type = 'OUT' THEN amount ELSE 0 END), 0) AS pengeluaran_bulan_ini,
                COUNT(*) AS transaksi_bulan_ini
            FROM cash_transactions
            WHERE MONTH(date) = MONTH(CURDATE()) AND YEAR(date) = YEAR(CURDATE()) AND COALESCE(status, 'Posted') != 'Cancelled'
        `);
        const [recent_transactions] = await db.execute(`
            SELECT ct.id, ct.reference, DATE_FORMAT(ct.date, '%Y-%m-%d') AS date_str,
                   ct.transaction_type, ct.payee, ct.description, ct.amount, ct.status,
                   fb.name AS from_bank_name, tb.name AS to_bank_name, c.name AS coa_name
            FROM cash_transactions ct
            LEFT JOIN bank_accounts fb ON ct.from_bank_id = fb.id
            LEFT JOIN bank_accounts tb ON ct.to_bank_id = tb.id
            LEFT JOIN chart_of_accounts c ON ct.coa_id = c.id
            ORDER BY ct.date DESC, ct.id DESC
            LIMIT 8
        `);

        return res.json(serialize({
            saldo_kas: balances?.saldo_kas || 0,
            saldo_bank: balances?.saldo_bank || 0,
            total_saldo: Number(balances?.saldo_kas || 0) + Number(balances?.saldo_bank || 0),
            total_accounts: balances?.total_accounts || 0,
            penerimaan_hari_ini: todayTx?.penerimaan_hari_ini || 0,
            pengeluaran_hari_ini: todayTx?.pengeluaran_hari_ini || 0,
            transfer_hari_ini: todayTx?.transfer_hari_ini || 0,
            penerimaan_bulan_ini: monthTx?.penerimaan_bulan_ini || 0,
            pengeluaran_bulan_ini: monthTx?.pengeluaran_bulan_ini || 0,
            transaksi_bulan_ini: monthTx?.transaksi_bulan_ini || 0,
            accounts,
            recent_transactions
        }));
    } catch (error) {
        console.error('kasBankStats Error:', error);
        res.status(500).json({ message: error.message });
    }
};

exports.glStats = async (req, res) => {
    try {
        const [[{ total_accounts }]] = await db.execute(`SELECT COUNT(*) AS total_accounts FROM chart_of_accounts WHERE is_active = 1`);
        const [[{ journals_this_month }]] = await db.execute(`SELECT COUNT(*) AS journals_this_month FROM journal_entries WHERE status = 'Posted' AND MONTH(date) = MONTH(CURDATE()) AND YEAR(date) = YEAR(CURDATE())`);
        const [[{ total_journals }]] = await db.execute(`SELECT COUNT(*) AS total_journals FROM journal_entries WHERE status = 'Posted'`);
        const [[totals]] = await db.execute(`
            SELECT
                COALESCE(SUM(jl.debit), 0) AS total_debit,
                COALESCE(SUM(jl.credit), 0) AS total_credit,
                COALESCE(SUM(CASE WHEN MONTH(je.date) = MONTH(CURDATE()) AND YEAR(je.date) = YEAR(CURDATE()) THEN jl.debit ELSE 0 END), 0) AS monthly_debit,
                COALESCE(SUM(CASE WHEN MONTH(je.date) = MONTH(CURDATE()) AND YEAR(je.date) = YEAR(CURDATE()) THEN jl.credit ELSE 0 END), 0) AS monthly_credit
            FROM journal_entry_lines jl
            JOIN journal_entries je ON jl.journal_id = je.id
            WHERE je.status = 'Posted'
        `);
        const [recent_journals] = await db.execute(`
            SELECT je.id, je.reference, DATE_FORMAT(je.date, '%Y-%m-%d') AS date_str,
                   je.description, je.source_type, je.journal_type, je.status,
                   COALESCE((SELECT SUM(debit) FROM journal_entry_lines WHERE journal_id = je.id), 0) AS total_debit,
                   COALESCE((SELECT SUM(credit) FROM journal_entry_lines WHERE journal_id = je.id), 0) AS total_credit
            FROM journal_entries je
            ORDER BY je.date DESC, je.id DESC
            LIMIT 8
        `);

        return res.json(serialize({
            total_accounts,
            journals_this_month,
            total_journals,
            total_debit: totals?.total_debit || 0,
            total_credit: totals?.total_credit || 0,
            monthly_debit: totals?.monthly_debit || 0,
            monthly_credit: totals?.monthly_credit || 0,
            recent_journals
        }));
    } catch (error) {
        console.error('glStats Error:', error);
        res.status(500).json({ message: error.message });
    }
};

exports.executiveOverview = async (req, res) => {
    try {
        const [[stockAgg]] = await db.execute(`
            SELECT
                COALESCE(SUM(CASE WHEN COALESCE(ws.stock_condition, 'OK') = 'OK' THEN ws.qty_stock ELSE 0 END), 0) AS ok_qty,
                COALESCE(SUM(CASE WHEN ws.stock_condition IN ('NG', 'Hold', 'Quarantine') THEN ws.qty_stock ELSE 0 END), 0) AS ng_qty,
                COALESCE(SUM(CASE WHEN COALESCE(ws.stock_condition, 'OK') = 'OK' THEN ws.qty_stock * COALESCE(NULLIF(ws.hpp, 0), p.product_price, 0) ELSE 0 END), 0) AS ok_value,
                COALESCE(SUM(CASE WHEN ws.stock_condition IN ('NG', 'Hold', 'Quarantine') THEN ws.qty_stock * COALESCE(NULLIF(ws.hpp, 0), p.product_price, 0) ELSE 0 END), 0) AS ng_value
            FROM warehouse_stocks ws
            JOIN products p ON ws.product_id = p.id
            WHERE ws.qty_stock > 0
        `);
        const [[{ low_stock }]] = await db.execute(`SELECT COUNT(*) AS low_stock FROM product_locations WHERE stock <= min_qty AND min_qty > 0`);
        const [[{ pending_ng_disposals }]] = await db.execute(`SELECT COUNT(*) AS pending_ng_disposals FROM ng_disposals WHERE status != 'Completed'`);

        const [[{ active_pos }]] = await db.execute(`SELECT COUNT(*) AS active_pos FROM purchase_orders WHERE is_closed = 0 AND LOWER(COALESCE(status, '')) != 'cancelled'`);
        const [[{ total_hutang }]] = await db.execute(`SELECT COALESCE(SUM(due_amount), 0) AS total_hutang FROM purchase_invoices WHERE LOWER(COALESCE(status, '')) IN ('unpaid', 'pending', 'partial')`);

        const [[{ leg_rev }]] = await db.execute(`SELECT COALESCE(SUM(total_amount), 0) AS leg_rev FROM sales WHERE MONTH(date) = MONTH(CURDATE()) AND YEAR(date) = YEAR(CURDATE()) AND LOWER(COALESCE(status, '')) != 'cancelled'`);
        const [[{ pvsj_rev }]] = await db.execute(`SELECT COALESCE(SUM(total_amount), 0) AS pvsj_rev FROM penjualan_via_sj WHERE MONTH(date) = MONTH(CURDATE()) AND YEAR(date) = YEAR(CURDATE()) AND LOWER(COALESCE(status, '')) != 'cancelled'`);
        const [[{ pvso_rev }]] = await db.execute(`SELECT COALESCE(SUM(total_amount), 0) AS pvso_rev FROM penjualan_via_so WHERE MONTH(date) = MONTH(CURDATE()) AND YEAR(date) = YEAR(CURDATE()) AND LOWER(COALESCE(status, '')) != 'cancelled'`);
        const [[{ pvl_rev }]] = await db.execute(`SELECT COALESCE(SUM(total_amount), 0) AS pvl_rev FROM penjualan_langsung WHERE MONTH(date) = MONTH(CURDATE()) AND YEAR(date) = YEAR(CURDATE()) AND LOWER(COALESCE(status, '')) != 'cancelled'`);
        const [[{ leg_ar }]] = await db.execute(`SELECT COALESCE(SUM(due_amount), 0) AS leg_ar FROM sales WHERE LOWER(COALESCE(payment_status, '')) IN ('unpaid', 'partial')`);

        const [[{ active_wos }]] = await db.execute(`SELECT COUNT(*) AS active_wos FROM work_orders WHERE LOWER(COALESCE(status, '')) NOT IN ('completed', 'closed', 'cancelled')`);
        const [[{ qc_gate_pending }]] = await db.execute(`SELECT COUNT(*) AS qc_gate_pending FROM production_outputs WHERE status IN ('Pending_QC', 'QC_Verified')`);
        const [[{ crusher_kg }]] = await db.execute(`SELECT COALESCE(SUM(qty_regrind_resin), 0) AS crusher_kg FROM crusher_logs`);

        const [[cashAgg]] = await db.execute(`SELECT COALESCE(SUM(current_balance), 0) AS total_kas_bank FROM bank_accounts WHERE status = 'Active'`);
        const [[glAgg]] = await db.execute(`
            SELECT COUNT(DISTINCT je.id) AS journals_month, COALESCE(SUM(jl.debit), 0) AS total_debit
            FROM journal_entries je
            LEFT JOIN journal_entry_lines jl ON jl.journal_id = je.id
            WHERE je.status = 'Posted' AND MONTH(je.date) = MONTH(CURDATE()) AND YEAR(je.date) = YEAR(CURDATE())
        `);
        const [[{ pending_approvals }]] = await db.execute(`SELECT COUNT(*) AS pending_approvals FROM approval_requests WHERE status = 'pending'`);

        return res.json(serialize({
            inventory: {
                ok_qty: stockAgg?.ok_qty || 0,
                ng_qty: stockAgg?.ng_qty || 0,
                ok_value: stockAgg?.ok_value || 0,
                ng_value: stockAgg?.ng_value || 0,
                low_stock,
                pending_ng_disposals
            },
            procurement: {
                active_pos,
                total_hutang
            },
            sales: {
                monthly_revenue: Number(leg_rev || 0) + Number(pvsj_rev || 0) + Number(pvso_rev || 0) + Number(pvl_rev || 0),
                total_piutang: leg_ar || 0
            },
            manufacturing: {
                active_wos,
                qc_gate_pending,
                crusher_kg
            },
            finance: {
                total_kas_bank: cashAgg?.total_kas_bank || 0,
                journals_month: glAgg?.journals_month || 0,
                monthly_debit: glAgg?.total_debit || 0
            },
            approvals: {
                pending_total: pending_approvals || 0
            }
        }));
    } catch (error) {
        console.error('executiveOverview Error:', error);
        res.status(500).json({ message: error.message });
    }
};
