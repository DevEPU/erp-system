const db = require('../config/db');
const approvalService = require('../services/approvalService');
const stockService = require('../services/stockService');

async function getActiveMppApprovalRule(connection) {
    const [rows] = await connection.execute(
        `SELECT ar.*, t.id as type_id
         FROM approval_rules ar
         JOIN approval_types t ON ar.approval_types_id = t.id
         WHERE (t.approval_code = 'MPP' OR t.target_table = 'planning_produksi')
         AND ar.is_active = 1
         LIMIT 1`
    );
    return rows.length > 0 ? rows[0] : null;
}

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

// Generate reference code for PrO (Planning Produksi)
async function generatePROReference(connection) {
    const now = new Date();
    const year = now.getFullYear().toString().slice(-2);
    const month = String(now.getMonth()+1).padStart(2,'0');
    const prefix = `PRO/EPU/${year}/${month}/`;
    const globalYearPrefix = `PRO/EPU/${year}/%`;

    const [latest] = await connection.execute(
        'SELECT pro_code FROM planning_produksi WHERE pro_code LIKE ? ORDER BY id DESC LIMIT 1',
        [globalYearPrefix]
    );

    let sequence = 1;
    if (latest.length > 0) {
        const lastRef = latest[0].pro_code;
        const parts = lastRef.split('/');
        const lastSeqStr = parts[parts.length - 1];
        if (lastSeqStr && !isNaN(parseInt(lastSeqStr))) {
            sequence = parseInt(lastSeqStr) + 1;
        }
    }
    return `${prefix}${String(sequence).padStart(4, '0')}`;
}

exports.getPlanningProduksi = async (req, res) => {
    try {
        const { search, status } = req.query;
        let query = `
            SELECT pro.*, 
                   os.reference as os_reference,
                   COALESCE(os.customer_id, latest_po.customer_id) as customer_id,
                   COALESCE(c.customer_name, cust.customer_name) as customer_name,
                   COALESCE(latest_po.no_po_customer, latest_po.reference) as no_po_customer,
                   m.name as mold_name, m.code as mold_code,
                   COALESCE(mach.code, pro.machine_id) as machine_id,
                   mach.name as machine_name,
                   mach.code as machine_code,
                   COALESCE(p.product_name, wo_p.product_name) as product_name,
                   COALESCE(p.product_code, wo_p.product_code) as product_code,
                   COALESCE(p.product_unit, wo_p.product_unit) as product_unit,
                   wo.reference as wo_reference,
                   COALESCE(wom_stats.total_required, 0) as wo_total_required,
                   COALESCE(wom_stats.total_issued, 0) as wo_total_issued,
                   COALESCE(po_stats.total_received, 0) as total_received,
                   COALESCE(po_stats.po_count, 0) as po_count,
                   COALESCE(po_stats.wip_count, 0) as wip_count,
                   COALESCE(po_stats.repair_count, 0) as repair_count,
                   COALESCE(po_stats.verified_count, 0) as verified_count,
                   COALESCE(mcr_stats.pending_change_count, 0) as pending_change_count,
                   COALESCE(mcr_stats.pending_emergency_count, 0) as pending_emergency_count
            FROM planning_produksi pro
            LEFT JOIN order_sheets os ON pro.order_sheet_id = os.id
            LEFT JOIN customers c ON os.customer_id = c.id
            LEFT JOIN products p ON pro.product_id = p.id
            LEFT JOIN molds m ON pro.mold_id = m.id
            LEFT JOIN machines mach ON (pro.machine_id = mach.code OR pro.machine_id = CAST(mach.id AS CHAR))
            LEFT JOIN work_orders wo ON pro.wo_id = wo.id
            LEFT JOIN products wo_p ON wo.parent_product_id = wo_p.id
            LEFT JOIN (
                SELECT pod.product_id, po.customer_id, po.no_po_customer, po.reference
                FROM customer_po_details pod
                JOIN customer_po po ON pod.po_id = po.id
                ORDER BY po.id DESC
                LIMIT 1
            ) latest_po ON latest_po.product_id = COALESCE(pro.product_id, wo.parent_product_id)
            LEFT JOIN customers cust ON latest_po.customer_id = cust.id
            LEFT JOIN (
                SELECT work_order_id, 
                       SUM(qty_required) as total_required,
                       SUM(qty_issued) as total_issued
                FROM work_order_materials
                GROUP BY work_order_id
            ) wom_stats ON pro.wo_id = wom_stats.work_order_id
            LEFT JOIN (
                SELECT pro_id,
                       COUNT(*) as po_count,
                       SUM(CASE WHEN status = 'Received_FG' THEN qty_ok ELSE 0 END) as total_received,
                       SUM(CASE WHEN status IN ('WIP', 'SFG_PENDING_QC') THEN 1 ELSE 0 END) as wip_count,
                       SUM(CASE WHEN status = 'PENDING_REPAIR' THEN 1 ELSE 0 END) as repair_count,
                       SUM(CASE WHEN status = 'Verified_QC' THEN 1 ELSE 0 END) as verified_count
                FROM production_outputs
                GROUP BY pro_id
            ) po_stats ON pro.id = po_stats.pro_id
            LEFT JOIN (
                SELECT mcr.pro_id,
                       SUM(CASE WHEN mcr.status = 'Pending' AND mcr.is_emergency = 0 THEN 1 ELSE 0 END) as pending_change_count,
                       SUM(CASE WHEN mcr.status = 'Emergency_Applied' OR (mcr.is_emergency = 1 AND ar.status = 'pending') THEN 1 ELSE 0 END) as pending_emergency_count
                FROM mpp_change_requests mcr
                LEFT JOIN approval_requests ar ON ar.requestable_type = 'Modules\\\\Manufacturing\\\\Entities\\\\MPPChangeRequest' AND ar.requestable_id = mcr.id
                GROUP BY mcr.pro_id
            ) mcr_stats ON pro.id = mcr_stats.pro_id
        `;
        let params = [];
        let conditions = [];

        if (search) {
            conditions.push('(pro.pro_code LIKE ? OR os.reference LIKE ? OR p.product_name LIKE ? OR wo_p.product_name LIKE ? OR pro.operator_name LIKE ?)');
            params.push(`%${search}%`, `%${search}%`, `%${search}%`, `%${search}%`, `%${search}%`);
        }

        if (conditions.length > 0) {
            query += ' WHERE ' + conditions.join(' AND ');
        }

        query += ' ORDER BY pro.id DESC';
        const [rows] = await db.query(query, params);

        const mappedRows = rows.map(pro => {
            let computedStatus = 'Menunggu WO';

            if (pro.status === 'Waiting for Approval' || pro.status === 'Rejected' || pro.status === 'Pause') {
                computedStatus = pro.status;
            } else if (pro.wo_id) {
                const totalRequired = Number(pro.wo_total_required || 0);
                const totalIssued = Number(pro.wo_total_issued || 0);
                const totalReceived = Number(pro.total_received || 0);
                const poCount = Number(pro.po_count || 0);
                const wipCount = Number(pro.wip_count || 0);
                const repairCount = Number(pro.repair_count || 0);
                const verifiedCount = Number(pro.verified_count || 0);

                if (pro.status === 'Selesai' || (totalReceived > 0 && totalReceived >= Number(pro.target_qty))) {
                    computedStatus = 'Selesai / Done';
                } else if (totalRequired > 0 && totalIssued === 0) {
                    computedStatus = 'Menunggu Realisasi Bahan Baku';
                } else if (poCount === 0) {
                    computedStatus = 'Menunggu Molding';
                } else if (wipCount > 0) {
                    computedStatus = 'Menunggu QC Gate';
                } else if (repairCount > 0) {
                    computedStatus = 'Menunggu Perbaikan';
                } else if (verifiedCount > 0) {
                    computedStatus = 'Menunggu Penarikan FG';
                } else {
                    computedStatus = 'Dalam Produksi';
                }
            } else {
                computedStatus = 'Menunggu WO';
            }
            
            return {
                ...pro,
                raw_status: pro.status,
                status: computedStatus
            };
        });

        let filteredRows = mappedRows;
        if (status && status !== 'all' && status !== 'Semua') {
            filteredRows = mappedRows.filter(r => r.status.toLowerCase() === status.toLowerCase());
        }

        return res.json({ success: true, data: serialize(filteredRows) });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

exports.createPlanningProduksi = async (req, res) => {
    const connection = await db.getConnection();
    try {
        await connection.beginTransaction();
        const userId = req.user?.id || req.user?.userId || req.body.user_id || 1;
        const { 
            wo_id, 
            order_sheet_id, 
            product_id, 
            mold_id, 
            machine_id, 
            operator_name, 
            operator_lead,
            supervisor_name,
            shift, 
            shift_hours,
            shifts_data,
            uph_used,
            downtime_reason,
            target_qty, 
            start_date, 
            end_date,
            skip_approval
        } = req.body;

        const todayStr = new Date().toISOString().slice(0, 10);
        const effStartDate = start_date || (wo_id ? todayStr : null);
        const effEndDate = end_date || (wo_id ? todayStr : null);

        if ((!wo_id && !order_sheet_id && !product_id) || !target_qty || !effStartDate || !effEndDate) {
            await connection.rollback();
            return res.status(400).json({ message: 'Product ID, Order Sheet ID, or Work Order ID, target quantity, start date and end date are required' });
        }

        const activeMppRule = (!wo_id && !skip_approval) ? await getActiveMppApprovalRule(connection) : null;
        const isMultiShift = Array.isArray(shifts_data) && shifts_data.length > 0;
        const shiftEntries = isMultiShift
            ? shifts_data
            : [{
                shift: shift || 1,
                operator_lead: operator_lead || null,
                supervisor_name: supervisor_name || null,
                operator_name: operator_name || '',
                target_qty: target_qty
            }];

        const groupCode = isMultiShift && shifts_data.length > 1
            ? `SG-${Date.now()}-${Math.floor(Math.random() * 1000)}`
            : null;

        const createdItems = [];
        let requiresApproval = false;
        let approvalId = null;

        for (const entry of shiftEntries) {
            const proCode = await generatePROReference(connection);
            let initialStatus = activeMppRule ? 'Waiting for Approval' : 'Rencana';
            const entryTarget = Number(entry.target_qty || target_qty);

            const [insResult] = await connection.execute(
                `INSERT INTO planning_produksi 
                    (pro_code, wo_id, order_sheet_id, product_id, mold_id, machine_id, operator_name, operator_lead, supervisor_name, shift, shift_group_code, shift_hours, uph_used, downtime_reason, target_qty, actual_qty, start_date, end_date, status, created_at, updated_at)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, NOW(), NOW())`,
                [
                    proCode, 
                    wo_id || null, 
                    order_sheet_id || null, 
                    product_id || null, 
                    mold_id || null, 
                    machine_id || null, 
                    entry.operator_name || '', 
                    entry.operator_lead || null,
                    entry.supervisor_name || null,
                    Number(entry.shift || shift || 1),
                    groupCode,
                    shift_hours || 7.00,
                    uph_used || null,
                    downtime_reason || null,
                    entryTarget, 
                    effStartDate, 
                    effEndDate,
                    initialStatus
                ]
            );
            const newProId = insResult.insertId;

            if (activeMppRule) {
                const approval = await approvalService.createRequest(
                    'Modules\\Manufacturing\\Entities\\MPP',
                    newProId,
                    activeMppRule.type_id,
                    entryTarget,
                    userId,
                    connection,
                    { syncPendingStatus: true }
                );
                if (approval.status === 'pending') {
                    requiresApproval = true;
                    if (!approvalId) approvalId = approval.id;
                    initialStatus = 'Waiting for Approval';
                } else {
                    initialStatus = 'Rencana';
                    await connection.execute('UPDATE planning_produksi SET status = "Rencana" WHERE id = ?', [newProId]);
                }
            }

            createdItems.push({ id: newProId, pro_code: proCode, shift: Number(entry.shift || 1), status: initialStatus });
        }

        await connection.commit();
        const codesText = createdItems.map(c => c.pro_code).join(', ');
        return res.status(201).json({
            success: true,
            requires_approval: requiresApproval,
            approval_id: approvalId,
            message: createdItems.length > 1
                ? `${createdItems.length} MPP (Shift 1-3: ${codesText}) berhasil dibuat${requiresApproval ? ' dan menunggu persetujuan.' : '.'}`
                : requiresApproval
                    ? `MPP ${createdItems[0].pro_code} berhasil dibuat dan menunggu persetujuan (Approval Request).`
                    : 'Planning Produksi (PrO) created successfully',
            pro_code: createdItems[0].pro_code,
            data: createdItems.length > 1 ? createdItems : createdItems[0]
        });

    } catch (error) {
        await connection.rollback();
        console.error('createPlanningProduksi Error:', error);
        res.status(500).json({ message: error.message });
    } finally {
        connection.release();
    }
};

exports.getPlanningProduksiById = async (req, res) => {
    try {
        const { id } = req.params;
        const [rows] = await db.query(`
            SELECT pro.*,
                   os.reference as os_reference,
                   m.name as mold_name, m.code as mold_code,
                   COALESCE(p.product_name, wo_p.product_name) as product_name,
                   COALESCE(p.product_code, wo_p.product_code) as product_code,
                   COALESCE(p.product_unit, wo_p.product_unit) as product_unit,
                   wo.reference as wo_reference,
                   COALESCE(wom_stats.total_required, 0) as wo_total_required,
                   COALESCE(wom_stats.total_issued, 0) as wo_total_issued,
                   COALESCE(po_stats.total_received, 0) as total_received,
                   COALESCE(po_stats.po_count, 0) as po_count,
                   COALESCE(po_stats.wip_count, 0) as wip_count,
                   COALESCE(po_stats.repair_count, 0) as repair_count,
                   COALESCE(po_stats.verified_count, 0) as verified_count,
                   COALESCE(po_stats.total_ok, 0) as total_ok,
                   COALESCE(po_stats.total_ng, 0) as total_ng
            FROM planning_produksi pro
            LEFT JOIN order_sheets os ON pro.order_sheet_id = os.id
            LEFT JOIN products p ON pro.product_id = p.id
            LEFT JOIN molds m ON pro.mold_id = m.id
            LEFT JOIN work_orders wo ON pro.wo_id = wo.id
            LEFT JOIN products wo_p ON wo.parent_product_id = wo_p.id
            LEFT JOIN (
                SELECT work_order_id,
                       SUM(qty_required) as total_required,
                       SUM(qty_issued) as total_issued
                FROM work_order_materials
                GROUP BY work_order_id
            ) wom_stats ON pro.wo_id = wom_stats.work_order_id
            LEFT JOIN (
                SELECT pro_id,
                       COUNT(*) as po_count,
                       SUM(CASE WHEN status = 'Received_FG' THEN qty_ok ELSE 0 END) as total_received,
                       SUM(CASE WHEN status IN ('WIP', 'SFG_PENDING_QC') THEN 1 ELSE 0 END) as wip_count,
                       SUM(CASE WHEN status = 'PENDING_REPAIR' THEN 1 ELSE 0 END) as repair_count,
                       SUM(CASE WHEN status = 'Verified_QC' THEN 1 ELSE 0 END) as verified_count,
                       SUM(qty_ok) as total_ok,
                       SUM(qty_ng) as total_ng
                FROM production_outputs
                GROUP BY pro_id
            ) po_stats ON pro.id = po_stats.pro_id
            WHERE pro.id = ?
        `, [id]);

        if (rows.length === 0) {
            return res.status(404).json({ success: false, message: 'Planning Produksi not found' });
        }

        const pro = rows[0]; // must be declared before any query that uses pro.wo_id / pro.product_code

        // Fetch all production output logs for this PrO (deduplicated via subquery aggregation)
        const [outputLogs] = await db.query(`
            SELECT 
                po.id, po.pro_id, po.qty_ok, po.qty_ng, po.ng_type, po.notes,
                po.ng_category, po.status, po.created_at, po.updated_at,
                SUM(vc.qty_ng_component) as qty_ng_component,
                MAX(vc.status) as vc_status,
                MAX(mir.qty_requested) as replacement_qty,
                MAX(mir.status) as replacement_status
            FROM production_outputs po
            LEFT JOIN vendor_claims vc ON vc.production_output_id = po.id
            LEFT JOIN material_issuance_replacements mir ON mir.production_output_id = po.id
            WHERE po.pro_id = ?
            GROUP BY po.id, po.pro_id, po.qty_ok, po.qty_ng, po.ng_type, po.notes,
                     po.ng_category, po.status, po.created_at, po.updated_at
            ORDER BY po.id ASC
        `, [id]);

        // Fetch detailed vendor claims per output (for timeline NG details)
        // Using JOIN instead of IN subquery (old MySQL doesn't support LIMIT in IN subquery)
        const [vendorClaims] = await db.query(`
            SELECT vc.*, 
                   p.product_name, p.product_code
            FROM vendor_claims vc
            JOIN production_outputs po ON po.id = vc.production_output_id
            LEFT JOIN products p ON p.id = vc.product_id
            WHERE po.pro_id = ?
            ORDER BY vc.id ASC
        `, [id]);

        // Fetch material replacement details (for timeline)
        const [replacements] = await db.query(`
            SELECT mir.*, p.product_name, p.product_code
            FROM material_issuance_replacements mir
            LEFT JOIN products p ON p.id = mir.product_id
            WHERE mir.wo_id = ?
            ORDER BY mir.id ASC
        `, [pro.wo_id]);

        // Fetch BOM materials for this PrO's product
        const fgCode = pro.product_code;
        let bomMaterials = [];
        if (fgCode) {
            const [bomRows] = await db.query(
                'SELECT id FROM boms WHERE finished_good_code = ? AND status = "Aktif" LIMIT 1',
                [fgCode]
            );
            if (bomRows.length > 0) {
                const [items] = await db.query(
                    `SELECT bi.id, bi.item_type, bi.product_code, bi.product_name,
                            bi.qty as qty_per_unit, bi.unit as product_unit
                     FROM bom_items bi
                     WHERE bi.bom_id = ?
                     ORDER BY bi.item_type, bi.product_name`,
                    [bomRows[0].id]
                );
                bomMaterials = items;
            }
        }

        // Fetch material issuances for the linked Work Order (for timeline step 2)
        let materialIssuances = [];
        if (pro.wo_id) {
            const [miRows] = await db.query(`
                SELECT mi.id, mi.reference, mi.date, mi.status, mi.note, mi.created_at,
                       COUNT(mid.id) as item_count
                FROM material_issuances mi
                LEFT JOIN material_issuance_details mid ON mid.issuance_id = mi.id
                WHERE mi.work_order_id = ?
                GROUP BY mi.id, mi.reference, mi.date, mi.status, mi.note, mi.created_at
                ORDER BY mi.id ASC
            `, [pro.wo_id]);
            console.log('[DEBUG] MI query wo_id:', pro.wo_id, 'results:', miRows.length);
            materialIssuances = miRows;
        }

        // Fetch MPP change & emergency audit requests
        const [changeRequests] = await db.query(`
            SELECT mcr.*, u.name as requester_name, ar.status as approval_status, ar.request_mode
            FROM mpp_change_requests mcr
            LEFT JOIN users u ON mcr.created_by = u.id
            LEFT JOIN approval_requests ar ON ar.requestable_type = 'Modules\\\\Manufacturing\\\\Entities\\\\MPPChangeRequest' AND ar.requestable_id = mcr.id
            WHERE mcr.pro_id = ?
            ORDER BY mcr.id DESC
        `, [id]);

        return res.json({
            success: true,
            data: {
                ...serialize([pro])[0],
                outputLogs: serialize(outputLogs),
                bomMaterials: serialize(bomMaterials),
                materialIssuances: serialize(materialIssuances),
                vendorClaims: serialize(vendorClaims),
                replacements: serialize(replacements),
                changeRequests: serialize(changeRequests)
            }
        });
    } catch (error) {
        console.error('getPlanningProduksiById Error:', error);
        res.status(500).json({ message: error.message });
    }
};


exports.updatePlanningProduksi = async (req, res) => {
    const { id } = req.params;
    const {
        status, operator_name, operator_lead, machine_id, shift, shift_hours,
        uph_used, downtime_reason, target_qty, order_sheet_id, product_id, mold_id,
        start_date, end_date,
        is_emergency, action_mode, downtime_category, reason, emergency_reason,
        set_old_machine_maintenance, skip_approval
    } = req.body;

    const userId = req.user?.id || req.user?.userId || req.body.user_id || 1;
    const connection = await db.getConnection();

    try {
        await connection.beginTransaction();

        const [rows] = await connection.execute('SELECT * FROM planning_produksi WHERE id = ?', [id]);
        if (rows.length === 0) {
            await connection.rollback();
            return res.status(404).json({ message: 'Planning Produksi not found' });
        }
        const currentPro = rows[0];

        const emergencyFlag = Boolean(is_emergency) || action_mode === 'emergency';
        const isPauseAction = status === 'Pause' || action_mode === 'pause';
        const effectiveReason = (emergency_reason || reason || downtime_reason || '').trim();

        const buildFieldUpdates = () => {
            const updates = [];
            const params = [];
            const changePayload = {};
            const fieldEntries = [
                ['status', status],
                ['operator_name', operator_name],
                ['operator_lead', operator_lead],
                ['supervisor_name', req.body.supervisor_name],
                ['machine_id', machine_id],
                ['shift', shift],
                ['shift_hours', shift_hours],
                ['uph_used', uph_used],
                ['downtime_reason', downtime_reason !== undefined ? downtime_reason : (effectiveReason || undefined)],
                ['target_qty', target_qty],
                ['order_sheet_id', order_sheet_id],
                ['product_id', product_id],
                ['mold_id', mold_id],
                ['start_date', start_date],
                ['end_date', end_date]
            ];
            for (const [col, val] of fieldEntries) {
                if (val !== undefined) {
                    updates.push(`\`${col}\` = ?`);
                    params.push(val);
                    changePayload[col] = val;
                }
            }
            return { updates, params, changePayload };
        };

        const { updates, params, changePayload } = buildFieldUpdates();

        if (updates.length === 0 && !isPauseAction) {
            await connection.rollback();
            return res.status(400).json({ message: 'No fields to update' });
        }

        // Helper to generate MCR reference
        const genRequestNo = (prefix = 'MCR') => {
            const todayStr = new Date().toISOString().slice(0, 10).replace(/-/g, '');
            const rand = Math.floor(1000 + Math.random() * 9000);
            return `${prefix}-${todayStr}-${rand}`;
        };

        // PATH A: Emergency Override OR Safety/Breakdown Pause (NEVER blocked!)
        if (isPauseAction || emergencyFlag) {
            if (emergencyFlag && !effectiveReason) {
                await connection.rollback();
                return res.status(400).json({
                    success: false,
                    message: 'Alasan kendala / kejadian darurat wajib diisi untuk menggunakan Mode Darurat.'
                });
            }

            if (updates.length > 0) {
                params.push(id);
                await connection.execute(
                    `UPDATE planning_produksi SET ${updates.join(', ')}, updated_at = NOW() WHERE id = ?`,
                    params
                );
            }

            if (set_old_machine_maintenance && currentPro.machine_id) {
                await connection.execute(
                    `UPDATE machines SET status = 'Maintenance', updated_at = NOW() WHERE code = ? OR id = ?`,
                    [currentPro.machine_id, currentPro.machine_id]
                );
            }

            const reqNo = genRequestNo(emergencyFlag ? 'EMRG' : 'PAUSE');
            const [crIns] = await connection.execute(
                `INSERT INTO mpp_change_requests
                    (pro_id, request_number, pro_code, change_type, is_emergency, downtime_category, reason, old_data, change_data, status, created_by, created_at, updated_at)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'Emergency_Applied', ?, NOW(), NOW())`,
                [
                    id,
                    reqNo,
                    currentPro.pro_code,
                    isPauseAction ? 'pause' : 'emergency',
                    emergencyFlag ? 1 : 0,
                    downtime_category || (isPauseAction ? 'Pause Produksi' : 'Darurat Lapangan'),
                    effectiveReason || 'Penghentian sementara produksi',
                    JSON.stringify(currentPro),
                    JSON.stringify(changePayload),
                    userId
                ]
            );

            let postApprovalCreated = false;
            if (emergencyFlag) {
                const activeRule = await getActiveMppApprovalRule(connection);
                if (activeRule) {
                    const appr = await approvalService.createRequest(
                        'Modules\\Manufacturing\\Entities\\MPPChangeRequest',
                        crIns.insertId,
                        activeRule.type_id,
                        Number(target_qty || currentPro.target_qty || 0),
                        userId,
                        connection,
                        {
                            requestMode: 'post_approval',
                            notesMetadata: {
                                is_emergency: true,
                                downtime_category: downtime_category || 'Darurat Lapangan',
                                reason: effectiveReason
                            }
                        }
                    );
                    postApprovalCreated = appr.status === 'pending';
                }
            }

            await connection.commit();
            return res.json({
                success: true,
                emergency_applied: emergencyFlag,
                requires_post_approval: postApprovalCreated,
                request_number: reqNo,
                message: emergencyFlag
                    ? `Perubahan darurat (${reqNo}) LANGSUNG DITERAPKAN ke jadwal produksi.${postApprovalCreated ? ' Tiket Pengesahan Darurat (Post-Approval) telah dikirim ke atasan.' : ''}`
                    : `Produksi berhasil di-Pause (${reqNo}).`
            });
        }

        // PATH B: Normal Edit — check if MPP Approval Rule is active
        const activeRule = !skip_approval ? await getActiveMppApprovalRule(connection) : null;
        const canEditDirectly = !activeRule || currentPro.status === 'Waiting for Approval' || currentPro.status === 'Rejected';

        if (!canEditDirectly) {
            const reqNo = genRequestNo('MCR');
            const [crIns] = await connection.execute(
                `INSERT INTO mpp_change_requests
                    (pro_id, request_number, pro_code, change_type, is_emergency, downtime_category, reason, old_data, change_data, status, created_by, created_at, updated_at)
                 VALUES (?, ?, ?, 'edit', 0, ?, ?, ?, ?, 'Pending', ?, NOW(), NOW())`,
                [
                    id,
                    reqNo,
                    currentPro.pro_code,
                    downtime_category || 'Perubahan Terencana',
                    effectiveReason || 'Pengajuan perubahan jadwal/alokasi MPP',
                    JSON.stringify(currentPro),
                    JSON.stringify(changePayload),
                    userId
                ]
            );

            const appr = await approvalService.createRequest(
                'Modules\\Manufacturing\\Entities\\MPPChangeRequest',
                crIns.insertId,
                activeRule.type_id,
                Number(target_qty || currentPro.target_qty || 0),
                userId,
                connection
            );

            if (appr.status === 'pending') {
                await connection.commit();
                return res.json({
                    success: true,
                    requires_approval: true,
                    request_number: reqNo,
                    message: `Perubahan MPP diajukan (${reqNo}) dan menunggu persetujuan atasan. Jika kondisi darurat di lapangan, gunakan opsi Mode Darurat (Emergency Override).`
                });
            } else {
                await approvalService.applyMppChange(connection, crIns.insertId);
                await connection.execute('UPDATE mpp_change_requests SET status = "Approved", updated_at = NOW() WHERE id = ?', [crIns.insertId]);
                await connection.commit();
                return res.json({
                    success: true,
                    requires_approval: false,
                    message: 'Perubahan MPP otomatis disetujui dan langsung diterapkan.'
                });
            }
        }

        // PATH C: Direct Update (no active rule, or still draft waiting approval)
        params.push(id);
        await connection.execute(
            `UPDATE planning_produksi SET ${updates.join(', ')}, updated_at = NOW() WHERE id = ?`,
            params
        );
        await connection.commit();
        return res.json({ success: true, message: 'Planning Produksi updated successfully' });

    } catch (error) {
        await connection.rollback();
        res.status(500).json({ message: error.message });
    } finally {
        connection.release();
    }
};

exports.pausePlanningProduksi = async (req, res) => {
    req.body = {
        ...req.body,
        status: 'Pause',
        action_mode: 'pause'
    };
    return exports.updatePlanningProduksi(req, res);
};

// Helper to add OK stock in a warehouse and sync product_locations + products.product_quantity
async function addStock(connection, productId, warehouseId, qty, hpp = 0, supplierId = null, condition = 'OK') {
    await stockService.adjustWarehouseStock(connection, {
        productId,
        warehouseId,
        qty,
        condition,
        supplierId,
        hpp: Number(hpp || 0) > 0 ? Number(hpp) : null
    });
}

// Helper to deduct OK stock from a warehouse and sync product_locations + products.product_quantity
async function deductStock(connection, productId, warehouseId, qty, supplierId = null, condition = 'OK') {
    let query = `SELECT id, qty_stock FROM warehouse_stocks WHERE product_id = ? AND warehouse_id = ? AND COALESCE(stock_condition, 'OK') = ?`;
    let params = [productId, warehouseId, condition];
    if (supplierId !== null) {
        query += ` AND supplier_id = ?`;
        params.push(supplierId);
    } else {
        query += ` AND (supplier_id IS NULL OR supplier_id = 0)`;
    }
    const [rows] = await connection.execute(query, params);
    const available = rows.length > 0 ? Number(rows[0].qty_stock) : 0;
    if (available < qty) {
        const [pRows] = await connection.execute('SELECT product_name FROM products WHERE id = ?', [productId]);
        const pName = pRows[0]?.product_name || `Product ID ${productId}`;
        throw new Error(`Stok tidak mencukupi untuk ${pName}. Dibutuhkan: ${qty}, Tersedia: ${available}`);
    }
    await stockService.adjustWarehouseStock(connection, {
        productId,
        warehouseId,
        qty: -qty,
        condition,
        supplierId
    });
}

// Helper: case-insensitive BOM item type checks matching DB strings ('Work in Progress', 'WIP', 'Raw Material', 'Crusher')
const isWipItemType = (t) => {
    const s = String(t || '').trim().toLowerCase();
    return s === 'wip' || s === 'work in progress';
};
const isRawOrCrusherItemType = (t) => {
    const s = String(t || '').trim().toLowerCase();
    return s === 'raw' || s === 'raw material' || s === 'crusher';
};

exports.getProductionOutputs = async (req, res) => {
    try {
        const [rows] = await db.query(`
            SELECT po.*, 
                   pro.pro_code,
                   pro.wo_id,
                   os.reference as os_reference,
                   wo.reference as wo_reference,
                   COALESCE(p.id, wo.parent_product_id) as default_product_id,
                   COALESCE(wp.product_name, p.product_name, wo_p.product_name) as wip_product_name,
                   COALESCE(wp.product_code, p.product_code, wo_p.product_code) as wip_product_code,
                   COALESCE(sp.product_name, wp.product_name, p.product_name, wo_p.product_name) as product_name, 
                   COALESCE(sp.product_code, wp.product_code, p.product_code, wo_p.product_code) as product_code,
                   sp.product_name as sfg_product_name,
                   sp.product_code as sfg_product_code,
                   ngd.id as linked_ng_disposal_id,
                   ngd.reference_no as ng_disposal_ref,
                   ngd.status as ng_disposal_status,
                   ngd.action_taken as ng_disposal_action,
                   ngd.ng_total_value as ng_total_value,
                   ngd.regrind_product_id as regrind_product_id,
                   ngd.qty_regrind_resin as qty_regrind_resin,
                   ngd.regrind_total_value as regrind_total_value,
                   rp.product_name as regrind_product_name,
                   rp.product_code as regrind_product_code,
                   itq.id as qc_transfer_id,
                   itq.reference_no as qc_transfer_ref,
                   itq.status as qc_transfer_status
            FROM production_outputs po
            JOIN planning_produksi pro ON po.pro_id = pro.id
            LEFT JOIN order_sheets os ON pro.order_sheet_id = os.id
            LEFT JOIN products p ON pro.product_id = p.id
            LEFT JOIN work_orders wo ON pro.wo_id = wo.id
            LEFT JOIN products wo_p ON wo.parent_product_id = wo_p.id
            LEFT JOIN products wp ON po.wip_product_id = wp.id
            LEFT JOIN products sp ON po.sfg_product_id = sp.id
            LEFT JOIN ng_disposals ngd ON COALESCE(
                po.ng_disposal_id,
                (SELECT id FROM ng_disposals d2 WHERE d2.source_id = po.id AND d2.source_type IN ('Production', 'QC_Gate') ORDER BY d2.id DESC LIMIT 1)
            ) = ngd.id
            LEFT JOIN products rp ON ngd.regrind_product_id = rp.id
            LEFT JOIN internal_transfers itq ON itq.id = (
                SELECT it2.id FROM internal_transfers it2
                WHERE it2.transfer_type = 'PROD_TO_QC' AND it2.source_document_id = po.id
                ORDER BY it2.id DESC LIMIT 1
            )
            ORDER BY po.id DESC
        `);
        return res.json({ success: true, data: serialize(rows) });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

exports.receiveProductionOutput = async (req, res) => {
    const connection = await db.getConnection();
    try {
        await connection.beginTransaction();
        const {
            pro_id, qty_ok, qty_ng, type, component_ng_list, ng_type, notes, ng_category,
            wip_product_id, auto_crush = false, regrind_product_id = null, qty_regrind_resin = 0
        } = req.body;

        if (!pro_id || qty_ok === undefined || qty_ng === undefined) {
            return res.status(400).json({ message: 'Planning Produksi ID, Qty OK, and Qty NG are required' });
        }

        let qtyOk = Number(qty_ok);
        let qtyNg = Number(qty_ng);

        // 1. Validate PrO and fetch Finished Good / WIP details
        const [proRows] = await connection.execute(`
            SELECT pro.*, p.product_code as pro_product_code, p.product_name as pro_product_name,
                   wo.parent_product_id, wo_p.product_code as wo_product_code, wo_p.product_name as wo_product_name
            FROM planning_produksi pro
            LEFT JOIN products p ON pro.product_id = p.id
            LEFT JOIN work_orders wo ON pro.wo_id = wo.id
            LEFT JOIN products wo_p ON wo.parent_product_id = wo_p.id
            WHERE pro.id = ?`, [pro_id]);

        if (proRows.length === 0) {
            return res.status(404).json({ message: 'Planning Produksi not found' });
        }
        
        const pro = proRows[0];
        const fgCode = pro.pro_product_code || pro.wo_product_code;
        const targetProductId = Number(wip_product_id || pro.product_id || pro.parent_product_id);

        if (!targetProductId || !fgCode) {
            return res.status(400).json({ message: 'Finished Good product code or ID not found on associated PrO/Work Order' });
        }

        const [targetProdRows] = await connection.execute('SELECT product_code, product_name FROM products WHERE id = ?', [targetProductId]);
        if (targetProdRows.length === 0) {
            return res.status(400).json({ message: 'Target product not found' });
        }
        const targetProductCode = targetProdRows[0].product_code;

        // 2. Fetch active BOM (search by targetProductCode first, then fgCode)
        let [bomRows] = await connection.execute(
            'SELECT id, finished_good_qty FROM boms WHERE (finished_good_code = ? OR finished_good_code = ?) AND status = "Aktif" LIMIT 1',
            [targetProductCode, fgCode]
        );
        if (bomRows.length === 0) {
            return res.status(400).json({ message: `Active BOM for Finished Good ${fgCode} not found` });
        }
        const bomId = bomRows[0].id;
        const bomQty = Number(bomRows[0].finished_good_qty || 1);

        const [bomItems] = await connection.execute(
            'SELECT * FROM bom_items WHERE bom_id = ?',
            [bomId]
        );

        const wipItem = bomItems.find(item => item.product_code === targetProductCode && isWipItemType(item.item_type))
            || bomItems.find(item => isWipItemType(item.item_type));

        let inputs = [];
        if (wipItem && wipItem.product_code === targetProductCode) {
            inputs = bomItems.filter(item => item.parent_item_id === wipItem.id);
        } else {
            inputs = bomItems.filter(item => item.parent_item_id === null && item.product_code !== targetProductCode);
        }

        const resolvedInputs = [];
        let resinItem = null;
        let crusherBomItem = null;
        for (const item of inputs) {
            const [pRows] = await connection.execute('SELECT id, product_unit, product_type FROM products WHERE product_code = ? LIMIT 1', [item.product_code]);
            if (pRows.length > 0) {
                const inputProductId = pRows[0].id;
                const unit = pRows[0].product_unit || '';
                const pType = String(pRows[0].product_type || '').toLowerCase();
                const isCrusherMat = pType === 'crusher' || String(item.product_code).startsWith('EPCH');
                const isResin = isRawOrCrusherItemType(item.item_type) && (unit.toLowerCase() === 'kg' || unit.toLowerCase() === 'g' || String(item.product_code).startsWith('EPPP'));

                resolvedInputs.push({
                    ...item,
                    productId: inputProductId,
                    unit,
                    isResin
                });

                if (isCrusherMat && !crusherBomItem) {
                    crusherBomItem = { productId: inputProductId, qtyPerWip: Number(item.qty) / bomQty };
                }
                if (isResin && !resinItem) {
                    resinItem = { productId: inputProductId, qtyPerWip: Number(item.qty) / bomQty };
                }
            }
        }

        // Apply WO Material Mixing substitutions for backflush:
        // If raw materials in the BOM were converted into a Material Mixing product in PREP,
        // deduct the Material Mixing product from PROD instead of the original raw materials.
        if (pro.wo_id) {
            const [mixSubs] = await connection.execute(
                `SELECT DISTINCT source_product_id, mixing_product_id
                 FROM wo_mixing_substitutions
                 WHERE work_order_id = ?`,
                [pro.wo_id]
            );
            if (mixSubs.length > 0) {
                const subMap = new Map();
                for (const s of mixSubs) {
                    subMap.set(Number(s.source_product_id), Number(s.mixing_product_id));
                }

                const mergedMixInputs = new Map();
                const nonSubstitutedInputs = [];

                for (const item of resolvedInputs) {
                    const targetMixId = subMap.get(Number(item.productId));
                    if (targetMixId) {
                        const existing = mergedMixInputs.get(targetMixId);
                        if (existing) {
                            existing.qty = Number(existing.qty) + Number(item.qty);
                            existing.substitutedFrom.push(item.product_code);
                        } else {
                            const [mpRows] = await connection.execute(
                                'SELECT id, product_code, product_name, product_unit FROM products WHERE id = ? LIMIT 1',
                                [targetMixId]
                            );
                            const mp = mpRows[0];
                            mergedMixInputs.set(targetMixId, {
                                ...item,
                                productId: targetMixId,
                                product_code: mp?.product_code || item.product_code,
                                product_name: mp?.product_name || 'Material Mixing',
                                unit: mp?.product_unit || item.unit,
                                qty: Number(item.qty),
                                isResin: true,
                                isMixedSubstitute: true,
                                substitutedFrom: [item.product_code]
                            });
                        }
                    } else {
                        nonSubstitutedInputs.push(item);
                    }
                }

                if (mergedMixInputs.size > 0) {
                    resolvedInputs.length = 0;
                    resolvedInputs.push(...nonSubstitutedInputs, ...mergedMixInputs.values());
                    const firstMix = [...mergedMixInputs.values()][0];
                    resinItem = { productId: firstMix.productId, qtyPerWip: Number(firstMix.qty) / bomQty };
                }
            }
        }

        // Adjust qtyNg upwards based on component_ng_list if insert molding is active
        if (type === 'insert' && component_ng_list && component_ng_list.length > 0) {
            let maxImpliedNg = 0;
            for (const comp of component_ng_list) {
                const compInput = resolvedInputs.find(i => Number(i.productId) === Number(comp.product_id));
                if (compInput) {
                    const usage = Number(compInput.qty) / bomQty;
                    if (usage > 0) {
                        const impliedNg = Math.ceil(Number(comp.qty) / usage);
                        if (impliedNg > maxImpliedNg) {
                            maxImpliedNg = impliedNg;
                        }
                    }
                }
            }
            if (maxImpliedNg > qtyNg) {
                qtyNg = maxImpliedNg;
            }
        }

        const totalCycles = qtyOk + qtyNg;

        // 3. Deduct consumed materials from Gudang Produksi (warehouse_id = 2)
        //    - Stock sent to PROD stays in PROD (WH 2).
        //    - NG consumes leftover OK stock in PROD first; NG stays in PROD (WH 2, condition='NG').
        //    - Only create replacement/additional material request if shortage exceeds leftover in PROD.
        const getWhOkStock = async (productId, warehouseId) => {
            const [rows] = await connection.execute(
                `SELECT COALESCE(SUM(qty_stock), 0) as qty_ok
                 FROM warehouse_stocks
                 WHERE product_id = ? AND warehouse_id = ?
                   AND COALESCE(stock_condition, 'OK') = 'OK'
                   AND (supplier_id IS NULL OR supplier_id = 0)`,
                [productId, warehouseId]
            );
            return Number(rows[0]?.qty_ok || 0);
        };

        const compNgList = (type === 'insert' && Array.isArray(component_ng_list)) ? component_ng_list : [];
        const prodStockSummary = [];
        const additionalMaterialRequests = [];

        for (const item of resolvedInputs) {
            const usagePerWip = Number(item.qty) / bomQty;
            const isInsertComp = type === 'insert'
                && !item.isMixedSubstitute
                && !(resinItem && item.productId === resinItem.productId)
                && !(crusherBomItem && item.productId === crusherBomItem.productId);

            const qtyNeededForOk = Number((qtyOk * usagePerWip).toFixed(4));
            let qtyNeededForNg = Number((qtyNg * usagePerWip).toFixed(4));
            let compNgQty = 0;

            if (isInsertComp) {
                const compNgInput = compNgList.find(c => Number(c.product_id) === Number(item.productId));
                if (compNgInput) {
                    compNgQty = Number(compNgInput.qty || 0);
                } else if (qtyNg > 0 && compNgList.length === 0) {
                    compNgQty = qtyNeededForNg;
                }
                // Insert molding components salvaged from NG parts remain OK in PROD;
                // only permanently NG components consume leftover OK stock.
                qtyNeededForNg = Number(compNgQty.toFixed(4));
            }

            const qtyNeededTotal = Number((qtyNeededForOk + qtyNeededForNg).toFixed(4));
            const availableOkInProd = await getWhOkStock(item.productId, 2);

            if (availableOkInProd < qtyNeededForOk) {
                const [pRows] = await connection.execute('SELECT product_name, product_code FROM products WHERE id = ?', [item.productId]);
                const pName = pRows[0]?.product_name || item.product_code || `Product ID ${item.productId}`;
                throw new Error(
                    `Stok di Gudang Produksi (PROD) tidak mencukupi untuk hasil OK ${pName}. Dibutuhkan: ${qtyNeededForOk}, Tersedia OK di PROD: ${availableOkInProd}.`
                );
            }

            let deductedOk = qtyNeededTotal;
            let ngCoveredByProd = qtyNeededForNg;
            let shortageQty = 0;

            if (availableOkInProd < qtyNeededTotal) {
                // Consume all leftover OK in PROD first, then request ONLY the shortage
                const leftoverForNg = Number((availableOkInProd - qtyNeededForOk).toFixed(4));
                deductedOk = availableOkInProd;
                ngCoveredByProd = Math.max(0, leftoverForNg);
                shortageQty = Number((qtyNeededTotal - availableOkInProd).toFixed(4));
            }

            if (deductedOk > 0) {
                await deductStock(connection, item.productId, 2, deductedOk);
            }

            const remainingOkAfter = Number((availableOkInProd - deductedOk).toFixed(4));
            prodStockSummary.push({
                productId: item.productId,
                productCode: item.product_code,
                unit: item.unit,
                isInsertComp,
                availableBefore: availableOkInProd,
                usedForOk: qtyNeededForOk,
                ngCoveredByProd,
                remainingOkAfter,
                shortageQty
            });
        }

        // 4. Record production output (WIP ready for QC Gate inspection)
        const [result] = await connection.execute(
            `INSERT INTO production_outputs (pro_id, wip_product_id, qty_ok, qty_ng, ng_type, notes, ng_category, status, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, 'WIP', NOW(), NOW())`,
            [pro_id, targetProductId, qtyOk, qtyNg, ng_type || null, notes || null, ng_category || null]
        );
        const outputId = result.insertId;

        // 5. Auto-create PROD_TO_QC transfer (In_Transit) for OK WIP output so QC must verify receipt BEFORE Check Sheet Mutu!
        //    (Stock leaves PROD (2) into In_Transit and enters QC Gate warehouse (7) ONLY after QC confirms receipt.)
        let qcTransferRef = null;
        let qcTransferId = null;
        if (qtyOk > 0) {
            const [qcWhRows] = await connection.execute(
                "SELECT id FROM warehouses WHERE id = 7 OR UPPER(short_name) = 'QC' OR code = '007' ORDER BY (id = 7) DESC LIMIT 1"
            );
            const qcWhId = qcWhRows.length > 0 ? Number(qcWhRows[0].id) : 7;

            // Record WIP OK briefly in PROD (2) then deduct as shipped In_Transit to QC Gate
            const now = new Date();
            const year = now.getFullYear().toString().slice(-2);
            const month = String(now.getMonth() + 1).padStart(2, '0');
            const prefix = `P2Q/EPU/${year}/${month}/`;
            const [latestTrf] = await connection.execute(
                'SELECT reference_no FROM internal_transfers WHERE reference_no LIKE ? ORDER BY id DESC LIMIT 1',
                [`P2Q/EPU/${year}/%`]
            );
            let seq = 1;
            if (latestTrf.length > 0) {
                const parts = latestTrf[0].reference_no.split('/');
                const lastNum = parseInt(parts[parts.length - 1], 10);
                if (!isNaN(lastNum)) seq = lastNum + 1;
            }
            qcTransferRef = `${prefix}${String(seq).padStart(4, '0')}`;

            const [trfRes] = await connection.execute(
                `INSERT INTO internal_transfers (
                    reference_no, transfer_type, from_warehouse_id, to_warehouse_id,
                    source_document_id, source_reference, status, transferred_by,
                    transfer_date, notes, created_at, updated_at
                 ) VALUES (?, 'PROD_TO_QC', 2, ?, ?, ?, 'In_Transit', ?, ?, ?, NOW(), NOW())`,
                [
                    qcTransferRef,
                    qcWhId,
                    outputId,
                    pro.pro_code || `PRO-${pro_id}`,
                    req.user?.name || pro.operator_name || 'Operator Produksi',
                    now.toISOString().split('T')[0],
                    notes || `Pengiriman otomatis hasil realisasi produksi ${pro.pro_code || pro_id} ke QC Gate`
                ]
            );
            qcTransferId = trfRes.insertId;

            const [tProd] = await connection.execute('SELECT product_unit FROM products WHERE id = ?', [targetProductId]);
            await connection.execute(
                `INSERT INTO internal_transfer_details (
                    transfer_id, product_id, supplier_id, qty_sent, qty_received, qty_rejected, unit, notes, created_at, updated_at
                 ) VALUES (?, ?, NULL, ?, 0, 0, ?, ?, NOW(), NOW())`,
                [qcTransferId, targetProductId, qtyOk, tProd[0]?.product_unit || 'PCS', `Output Realisasi #${outputId}`]
            );
        }

        // 6. Synchronize Machine WIP NG into Stock NG (WH=2 PROD) + ng_disposals (or immediate Crusher if auto_crush=true)
        let ngDisposalResult = null;
        if (qtyNg > 0) {
            const effectiveRegrindId = regrind_product_id ? Number(regrind_product_id) : (crusherBomItem?.productId || resinItem?.productId || null);
            const effectiveRegrindQty = Number(qty_regrind_resin || 0) > 0
                ? Number(qty_regrind_resin)
                : (resinItem ? qtyNg * resinItem.qtyPerWip : (crusherBomItem ? qtyNg * crusherBomItem.qtyPerWip : 0));

            const reasonText = [ng_category, ng_type].filter(Boolean).join(' - ') || 'NG Keluar dari Mesin (WIP)';
            ngDisposalResult = await stockService.createLinkedNgRecord(connection, {
                productId: targetProductId,
                warehouseId: 2,
                qty: qtyNg,
                condition: 'NG',
                sourceType: 'Production',
                sourceId: outputId,
                workOrderId: pro.wo_id || null,
                actionTaken: 'Sent_To_Crusher',
                reason: reasonText,
                notes: notes || `NG Mesin PrO ${pro.pro_code || pro_id}`,
                processedBy: req.user?.name || pro.operator_name || 'Operator Produksi',
                userId: req.user?.id || 1,
                addStockToWarehouse: true,
                autoCrush: Boolean(auto_crush && effectiveRegrindId && effectiveRegrindQty > 0),
                regrindProductId: effectiveRegrindId,
                qtyRegrindResin: effectiveRegrindQty
            });

            if (ngDisposalResult?.disposalId) {
                await connection.execute(
                    'UPDATE production_outputs SET ng_disposal_id = ? WHERE id = ?',
                    [ngDisposalResult.disposalId, outputId]
                );
            }
        }

        // 6b. Record component NG inside PROD (WH 2, condition='NG') and request additional material ONLY for shortage
        for (const info of prodStockSummary) {
            if (info.isInsertComp && info.ngCoveredByProd > 0) {
                await stockService.createLinkedNgRecord(connection, {
                    productId: info.productId,
                    warehouseId: 2,
                    qty: info.ngCoveredByProd,
                    condition: 'NG',
                    sourceType: 'Production',
                    sourceId: outputId,
                    workOrderId: pro.wo_id || null,
                    actionTaken: 'Returned_To_Vendor',
                    reason: `Komponen NG di Gudang Produksi (${pro.pro_code || pro_id})`,
                    notes: notes || `Sisa OK PROD: ${info.remainingOkAfter} ${info.unit}, NG PROD: ${info.ngCoveredByProd} ${info.unit}`,
                    processedBy: req.user?.name || 'Operator Produksi',
                    userId: req.user?.id || 1,
                    addStockToWarehouse: true
                });
                await connection.execute(
                    `INSERT INTO crusher_logs (production_output_id, component_product_id, qty_ng_component, qty_regrind_resin, action, source_type, work_order_id, created_at, updated_at)
                     VALUES (?, ?, ?, 0, 'Recorded in PROD (NG Component)', 'Production_NG', ?, NOW(), NOW())`,
                    [outputId, info.productId, info.ngCoveredByProd, pro.wo_id || null]
                );
                await connection.execute(
                    `INSERT INTO vendor_claims (production_output_id, product_id, qty_ng_component, status, created_at, updated_at)
                     VALUES (?, ?, ?, 'QUARANTINED', NOW(), NOW())`,
                    [outputId, info.productId, info.ngCoveredByProd]
                );
            }

            if (info.shortageQty > 0 && pro.wo_id) {
                await connection.execute(
                    `INSERT INTO material_issuance_replacements (wo_id, production_output_id, product_id, qty_requested, status, created_at, updated_at)
                     VALUES (?, ?, ?, ?, 'PENDING_QC', NOW(), NOW())`,
                    [pro.wo_id, outputId, info.productId, info.shortageQty]
                );
                additionalMaterialRequests.push({
                    product_id: info.productId,
                    product_code: info.productCode,
                    qty_requested: info.shortageQty,
                    unit: info.unit
                });
            }
        }

        // 7. Update actual qty in planning_produksi
        await connection.execute(
            `UPDATE planning_produksi SET actual_qty = actual_qty + ?, status = 'Berjalan', updated_at = NOW() WHERE id = ?`,
            [qtyOk, pro_id]
        );

        await connection.commit();

        const compSummaries = prodStockSummary
            .filter(s => s.isInsertComp)
            .map(s => `${s.productCode}: Sisa OK PROD ${s.remainingOkAfter} ${s.unit}, NG PROD ${s.ngCoveredByProd} ${s.unit}${s.shortageQty > 0 ? `, Minta Tambahan ${s.shortageQty} ${s.unit}` : ''}`);
        const extraReqText = additionalMaterialRequests.length > 0
            ? ` Kekurangan melebihi sisa PROD, otomatis diajukan permintaan material tambahan: ${additionalMaterialRequests.map(r => `${r.product_code} (${r.qty_requested} ${r.unit})`).join(', ')}.`
            : '';

        let finalMessage = ngDisposalResult
            ? `Realisasi hasil produksi tersimpan. ${qtyNg} pcs NG tercatat ke Stock NG Gudang Produksi (${ngDisposalResult.referenceNo}).`
            : 'Realisasi hasil produksi berhasil disimpan.';
        if (qcTransferRef) {
            finalMessage += ` ${qtyOk} pcs OK otomatis masuk antrean Penerimaan Produksi QC (${qcTransferRef}, In_Transit) untuk verifikasi terima sebelum Check Sheet Mutu.`;
        }
        if (compSummaries.length > 0) {
            finalMessage += ` [${compSummaries.join(' | ')}]`;
        }
        finalMessage += extraReqText;

        return res.status(201).json({
            success: true,
            message: finalMessage,
            output_id: outputId.toString(),
            qc_transfer_id: qcTransferId,
            qc_transfer_ref: qcTransferRef,
            ng_disposal: ngDisposalResult,
            prod_stock_summary: prodStockSummary,
            additional_material_requests: additionalMaterialRequests
        });

    } catch (error) {
        await connection.rollback();
        console.error('receiveProductionOutput Error:', error);
        res.status(500).json({ message: error.message });
    } finally {
        connection.release();
    }
};

exports.receiveAssemblyOutput = async (req, res) => {
    const connection = await db.getConnection();
    try {
        await connection.beginTransaction();
        const { pro_id, qty_assembled_ok, qty_assembled_ng } = req.body;

        if (!pro_id || qty_assembled_ok === undefined || qty_assembled_ng === undefined) {
            return res.status(400).json({ message: 'Planning Produksi ID, Qty Assembled OK, and Qty Assembled NG are required' });
        }

        const qtyOk = Number(qty_assembled_ok);
        const qtyNg = Number(qty_assembled_ng);
        const totalAssembled = qtyOk + qtyNg;

        if (totalAssembled <= 0) {
            return res.status(400).json({ message: 'Total assembled quantity must be greater than 0' });
        }

        // 1. Fetch PrO details
        const [proRows] = await connection.execute(`
            SELECT pro.*, p.product_code as pro_product_code, p.product_name as pro_product_name,
                   wo.parent_product_id, wo_p.product_code as wo_product_code
            FROM planning_produksi pro
            LEFT JOIN products p ON pro.product_id = p.id
            LEFT JOIN work_orders wo ON pro.wo_id = wo.id
            LEFT JOIN products wo_p ON wo.parent_product_id = wo_p.id
            WHERE pro.id = ?`, [pro_id]);

        if (proRows.length === 0) {
            return res.status(404).json({ message: 'Planning Produksi not found' });
        }

        const pro = proRows[0];
        const fgCode = pro.pro_product_code || pro.wo_product_code;
        const targetProductId = pro.product_id || pro.parent_product_id;

        // Fetch target product code
        const [targetProdRows] = await connection.execute('SELECT product_code FROM products WHERE id = ?', [targetProductId]);
        if (targetProdRows.length === 0) {
            return res.status(400).json({ message: 'Target product not found' });
        }
        const targetProductCode = targetProdRows[0].product_code;

        // 2. Fetch active BOM of Finished Good
        const [bomRows] = await connection.execute(
            'SELECT id, finished_good_qty FROM boms WHERE finished_good_code = ? AND status = "Aktif" LIMIT 1',
            [fgCode]
        );
        if (bomRows.length === 0) {
            return res.status(400).json({ message: `Active BOM for Finished Good ${fgCode} not found` });
        }
        const bomId = bomRows[0].id;
        const bomQty = Number(bomRows[0].finished_good_qty || 1);

        // Fetch all items in this BOM
        const [bomItems] = await connection.execute(
            'SELECT * FROM bom_items WHERE bom_id = ?',
            [bomId]
        );

        // Find the WIP item in the BOM (matching both 'WIP' and 'Work in Progress')
        const wipItem = bomItems.find(item => isWipItemType(item.item_type));
        if (!wipItem) {
            return res.status(400).json({ message: 'BOM does not contain a WIP item. Cannot perform assembly check.' });
        }

        const [wipProdRows] = await connection.execute('SELECT id FROM products WHERE product_code = ? LIMIT 1', [wipItem.product_code]);
        if (wipProdRows.length === 0) {
            return res.status(400).json({ message: `Product for WIP code ${wipItem.product_code} not found` });
        }
        const wipProductId = wipProdRows[0].id;

        // Find other components (root-level items that are not the WIP itself)
        const componentItems = bomItems.filter(item => item.parent_item_id === null && item.product_code !== wipItem.product_code && item.product_code !== targetProductCode);

        // 3. Deduct WIP and Components from Gudang Produksi (warehouse_id = 2)
        // Deduct WIP
        await deductStock(connection, wipProductId, 2, totalAssembled);

        // Deduct Components
        for (const item of componentItems) {
            const [pRows] = await connection.execute('SELECT id FROM products WHERE product_code = ? LIMIT 1', [item.product_code]);
            if (pRows.length === 0) continue;
            const compProductId = pRows[0].id;
            const compQtyNeeded = totalAssembled * Number(item.qty) / bomQty;

            await deductStock(connection, compProductId, 2, compQtyNeeded);
        }

        // 4. Record assembly output as SFG_PENDING_QC
        const [result] = await connection.execute(
            `INSERT INTO production_outputs (pro_id, wip_product_id, sfg_product_id, qty_ok, qty_ng, status, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, 'SFG_PENDING_QC', NOW(), NOW())`,
            [pro_id, wipProductId, targetProductId, qtyOk, qtyNg]
        );
        const outputId = result.insertId;

        // 5. Add SFG (using targetProductId) to Gudang Produksi (warehouse_id = 2)
        if (qtyOk > 0) {
            await addStock(connection, targetProductId, 2, qtyOk);
        }

        // 6. Handle Assembly NG: record into Stock NG + ng_disposals and salvage OK components
        if (qtyNg > 0) {
            const ngRes = await stockService.createLinkedNgRecord(connection, {
                productId: wipProductId || targetProductId,
                warehouseId: 2,
                qty: qtyNg,
                condition: 'NG',
                sourceType: 'Production',
                sourceId: outputId,
                workOrderId: pro.wo_id || null,
                actionTaken: 'Sent_To_Crusher',
                reason: `NG Perakitan / Assembly PrO ${pro.pro_code || pro_id}`,
                processedBy: req.user?.name || 'Operator Assembly',
                userId: req.user?.id || 1,
                addStockToWarehouse: true
            });
            if (ngRes?.disposalId) {
                await connection.execute('UPDATE production_outputs SET ng_disposal_id = ? WHERE id = ?', [ngRes.disposalId, outputId]);
            }

            // Salvage the components used in the assembly NG cycles and return them to Gudang Produksi (warehouse_id = 2)
            for (const item of componentItems) {
                const [pRows] = await connection.execute('SELECT id FROM products WHERE product_code = ? LIMIT 1', [item.product_code]);
                if (pRows.length === 0) continue;
                const compProductId = pRows[0].id;
                const compQtySalvaged = qtyNg * Number(item.qty) / bomQty;

                await addStock(connection, compProductId, 2, compQtySalvaged);
            }
        }

        await connection.commit();
        return res.status(201).json({
            success: true,
            message: 'Assembly realization output received successfully',
            output_id: outputId.toString()
        });

    } catch (error) {
        await connection.rollback();
        console.error('receiveAssemblyOutput Error:', error);
        res.status(500).json({ message: error.message });
    } finally {
        connection.release();
    }
};

exports.repairOutputSubmit = async (req, res) => {
    const connection = await db.getConnection();
    try {
        await connection.beginTransaction();
        const { production_output_id, qty_repaired_ok, qty_repaired_ng } = req.body;

        if (!production_output_id || qty_repaired_ok === undefined || qty_repaired_ng === undefined) {
            return res.status(400).json({ message: 'Production Output ID, Qty Repaired OK, and Qty Repaired NG are required' });
        }

        const qtyOk = Number(qty_repaired_ok);
        const qtyNg = Number(qty_repaired_ng);

        // Fetch production output
        const [poRows] = await connection.execute('SELECT * FROM production_outputs WHERE id = ?', [production_output_id]);
        if (poRows.length === 0) {
            return res.status(404).json({ message: 'Production Output not found' });
        }
        const prodOutput = poRows[0];

        if (prodOutput.status !== 'PENDING_REPAIR') {
            return res.status(400).json({ message: 'Only production outputs with PENDING_REPAIR status can be repaired' });
        }

        // Fetch PrO & BOM to find resin/component properties for scrap logic
        const [proRows] = await connection.execute(`
            SELECT pro.*, p.product_code as pro_product_code, wo.parent_product_id, wo_p.product_code as wo_product_code
            FROM planning_produksi pro
            LEFT JOIN products p ON pro.product_id = p.id
            LEFT JOIN work_orders wo ON pro.wo_id = wo.id
            LEFT JOIN products wo_p ON wo.parent_product_id = wo_p.id
            WHERE pro.id = ?`, [prodOutput.pro_id]);
        
        const pro = proRows[0];
        const fgCode = pro.pro_product_code || pro.wo_product_code;
        const targetProductId = prodOutput.wip_product_id || pro.product_id || pro.parent_product_id;
        const sfgProductId = prodOutput.sfg_product_id || targetProductId;

        // 1. Handle Repaired OK items (move Hold -> OK on target/SFG in Produksi warehouse 2)
        if (qtyOk > 0) {
            const [holdRows] = await connection.execute(
                `SELECT COALESCE(SUM(qty_stock), 0) as hold_qty FROM warehouse_stocks
                 WHERE product_id = ? AND warehouse_id = 2 AND COALESCE(stock_condition, 'OK') = 'Hold'`,
                [targetProductId]
            );
            const holdAvail = Number(holdRows[0]?.hold_qty || 0);
            if (holdAvail > 0) {
                await deductStock(connection, targetProductId, 2, Math.min(holdAvail, qtyOk), null, 'Hold');
            }
            await addStock(connection, sfgProductId, 2, qtyOk);
        }

        // 2. Handle Repaired NG items (unrepairable -> move Hold -> NG in Produksi & create/update ng_disposals)
        if (qtyNg > 0) {
            const [holdRows] = await connection.execute(
                `SELECT COALESCE(SUM(qty_stock), 0) as hold_qty FROM warehouse_stocks
                 WHERE product_id = ? AND warehouse_id = 2 AND COALESCE(stock_condition, 'OK') = 'Hold'`,
                [targetProductId]
            );
            const holdAvail = Number(holdRows[0]?.hold_qty || 0);
            if (holdAvail > 0) {
                await deductStock(connection, targetProductId, 2, Math.min(holdAvail, qtyNg), null, 'Hold');
            }

            const ngRes = await stockService.createLinkedNgRecord(connection, {
                productId: targetProductId,
                warehouseId: 2,
                qty: qtyNg,
                condition: 'NG',
                sourceType: 'QC_Gate',
                sourceId: production_output_id,
                workOrderId: pro.wo_id || null,
                actionTaken: 'Sent_To_Crusher',
                reason: `Gagal Repair (PrO ${pro.pro_code || prodOutput.pro_id})`,
                processedBy: req.user?.name || 'Operator Repair',
                userId: req.user?.id || 1,
                addStockToWarehouse: true
            });
            if (ngRes?.disposalId) {
                await connection.execute('UPDATE production_outputs SET ng_disposal_id = ? WHERE id = ?', [ngRes.disposalId, production_output_id]);
            }
        }

        // If there was a linked Rework ng_disposal and all qtyOk repaired OK, mark it Completed
        if (prodOutput.ng_disposal_id && qtyOk > 0 && qtyNg === 0) {
            await connection.execute(
                `UPDATE ng_disposals SET status = 'Completed', updated_at = NOW() WHERE id = ? AND action_taken = 'Rework'`,
                [prodOutput.ng_disposal_id]
            );
        }

        // Update status of production output back to SFG_PENDING_QC so QC can verify repaired batch
        await connection.execute(
            `UPDATE production_outputs 
             SET status = 'SFG_PENDING_QC', qty_ok = ?, qty_ng = ?, updated_at = NOW() 
             WHERE id = ?`,
            [qtyOk, qtyNg, production_output_id]
        );

        // Update planning_produksi status back to 'Berjalan'
        await connection.execute(
            `UPDATE planning_produksi SET status = 'Berjalan', updated_at = NOW() WHERE id = ?`,
            [prodOutput.pro_id]
        );

        await connection.commit();
        return res.json({ success: true, message: 'Operator repair report submitted successfully. Items returned to QC.' });

    } catch (error) {
        await connection.rollback();
        console.error('repairOutputSubmit Error:', error);
        res.status(500).json({ message: error.message });
    } finally {
        connection.release();
    }
};

exports.qcVerification = async (req, res) => {
    const connection = await db.getConnection();
    try {
        await connection.beginTransaction();
        const { id } = req.params; // production_output_id
        const {
            status,
            qty_ok,
            qty_ng,
            qc_ng_qty,
            ng_type,
            notes,
            sfg_product_id,
            ng_action,
            auto_crush = false,
            regrind_product_id = null,
            qty_regrind_resin = 0
        } = req.body;

        if (!status || !['Verified_QC', 'NG_REPAIRABLE', 'NG_SCRAP'].includes(status)) {
            return res.status(400).json({ message: 'Valid status (Verified_QC, NG_REPAIRABLE, NG_SCRAP) is required' });
        }

        // 1. Fetch production output
        const [poRows] = await connection.execute('SELECT * FROM production_outputs WHERE id = ?', [id]);
        if (poRows.length === 0) {
            return res.status(404).json({ message: 'Production Output not found' });
        }
        const prodOutput = poRows[0];

        if (!['SFG_PENDING_QC', 'WIP', 'WIP_RECEIVED_QC'].includes(prodOutput.status)) {
            return res.status(400).json({ message: 'Only production outputs with WIP_RECEIVED_QC, WIP, or SFG_PENDING_QC status can be verified' });
        }

        // Fetch PrO & BOM details
        const [proRows] = await connection.execute(`
            SELECT pro.*, p.product_code as pro_product_code, wo.parent_product_id, wo_p.product_code as wo_product_code
            FROM planning_produksi pro
            LEFT JOIN products p ON pro.product_id = p.id
            LEFT JOIN work_orders wo ON pro.wo_id = wo.id
            LEFT JOIN products wo_p ON wo.parent_product_id = wo_p.id
            WHERE pro.id = ?`, [prodOutput.pro_id]);
        
        const pro = proRows[0];
        const fgCode = pro.pro_product_code || pro.wo_product_code;
        const wipProductId = Number(prodOutput.wip_product_id || pro.product_id || pro.parent_product_id);
        const sfgProductId = Number(sfg_product_id || prodOutput.sfg_product_id || wipProductId);

        const oldQtyOk = Number(prodOutput.qty_ok || 0);
        const oldQtyNg = Number(prodOutput.qty_ng || 0);

        const newQtyOk = qty_ok !== undefined ? Math.max(0, Number(qty_ok)) : oldQtyOk;
        // qc_ng_qty explicitly states NEW NG found at QC Gate; otherwise compute delta against oldQtyNg (or oldQtyOk-newQtyOk)
        let qcNgFound = 0;
        if (qc_ng_qty !== undefined) {
            qcNgFound = Math.max(0, Number(qc_ng_qty));
        } else if (qty_ng !== undefined) {
            const parsedNg = Math.max(0, Number(qty_ng));
            if (oldQtyNg > 0 && parsedNg === oldQtyNg && newQtyOk < oldQtyOk && status !== 'Verified_QC') {
                qcNgFound = Math.max(0, oldQtyOk - newQtyOk);
            } else {
                qcNgFound = Math.max(0, parsedNg - oldQtyNg);
            }
        } else if (status !== 'Verified_QC' && newQtyOk < oldQtyOk) {
            qcNgFound = oldQtyOk - newQtyOk;
        }

        const checkedFromOldOk = newQtyOk + qcNgFound;
        const remainder = Math.max(0, oldQtyOk - checkedFromOldOk);
        const isWipToSfgConversion = Number(sfgProductId) !== Number(wipProductId);

        // 2. If user only verified part of the WIP batch, keep remaining unverified OK batch as WIP/SFG_PENDING_QC
        if (remainder > 0) {
            await connection.execute(
                `INSERT INTO production_outputs (pro_id, wip_product_id, qty_ok, qty_ng, status, created_at, updated_at)
                 VALUES (?, ?, ?, 0, ?, NOW(), NOW())`,
                [prodOutput.pro_id, wipProductId, remainder, prodOutput.status]
            );
        }

        // 3. Move stock in Gudang QC Gate (WH=7, with fallback to PROD WH=2 for legacy rows)
        const [qcWhRows] = await connection.execute(
            "SELECT id FROM warehouses WHERE id = 7 OR UPPER(short_name) = 'QC' OR code = '007' ORDER BY (id = 7) DESC LIMIT 1"
        );
        const qcWhId = qcWhRows.length > 0 ? Number(qcWhRows[0].id) : 7;
        const [qcCheckRows] = await connection.execute(
            `SELECT COALESCE(SUM(qty_stock), 0) as qty FROM warehouse_stocks
             WHERE product_id = ? AND warehouse_id = ? AND COALESCE(stock_condition, 'OK') = 'OK'`,
            [wipProductId, qcWhId]
        );
        const activeStageWhId = Number(qcCheckRows[0]?.qty || 0) > 0 ? qcWhId : 2;
        const wipUnitCost = await stockService.resolveProductUnitCost(connection, wipProductId, activeStageWhId);

        if (isWipToSfgConversion && newQtyOk > 0) {
            const [wipAvailRows] = await connection.execute(
                `SELECT COALESCE(SUM(qty_stock), 0) as qty FROM warehouse_stocks
                 WHERE product_id = ? AND warehouse_id = ? AND COALESCE(stock_condition, 'OK') = 'OK'`,
                [wipProductId, activeStageWhId]
            );
            const wipAvail = Number(wipAvailRows[0]?.qty || 0);
            if (wipAvail >= newQtyOk) {
                await deductStock(connection, wipProductId, activeStageWhId, newQtyOk);
            }
            await addStock(connection, sfgProductId, qcWhId, newQtyOk, wipUnitCost);
        }

        if (qcNgFound > 0) {
            const [wipAvailRows] = await connection.execute(
                `SELECT COALESCE(SUM(qty_stock), 0) as qty FROM warehouse_stocks
                 WHERE product_id = ? AND warehouse_id = ? AND COALESCE(stock_condition, 'OK') = 'OK'`,
                [wipProductId, activeStageWhId]
            );
            const wipAvail = Number(wipAvailRows[0]?.qty || 0);
            if (wipAvail > 0) {
                await deductStock(connection, wipProductId, activeStageWhId, Math.min(wipAvail, qcNgFound));
            }
        }

        // 4. Record linked NG into warehouse_stocks (NG/Hold) + ng_disposals (+ optional immediate Crusher)
        const effectiveNgAction = ng_action || (status === 'NG_REPAIRABLE' ? 'Rework' : 'Sent_To_Crusher');
        const ngStockCond = (status === 'NG_REPAIRABLE' || effectiveNgAction === 'Rework') ? 'Hold' : 'NG';
        const ngRowStatus = (status === 'NG_REPAIRABLE' || effectiveNgAction === 'Rework') ? 'PENDING_REPAIR' : 'Rejected';

        let ngDisposalResult = null;
        let finalStatus = newQtyOk > 0 ? 'Verified_QC' : ngRowStatus;

        if (newQtyOk > 0 && qcNgFound > 0) {
            // Split batch cleanly: original row holds Verified_QC (SFG OK), new child row holds the QC Gate NG batch
            await connection.execute(
                `UPDATE production_outputs
                 SET wip_product_id = ?, sfg_product_id = ?, qty_ok = ?, qty_ng = ?, status = 'Verified_QC',
                     notes = ?, updated_at = NOW()
                 WHERE id = ?`,
                [
                    wipProductId,
                    sfgProductId,
                    newQtyOk,
                    oldQtyNg,
                    notes !== undefined ? notes : prodOutput.notes,
                    id
                ]
            );

            const [ngChildRes] = await connection.execute(
                `INSERT INTO production_outputs
                 (pro_id, wip_product_id, sfg_product_id, qty_ok, qty_ng, ng_type, notes, status, created_at, updated_at)
                 VALUES (?, ?, ?, 0, ?, ?, ?, ?, NOW(), NOW())`,
                [
                    prodOutput.pro_id,
                    wipProductId,
                    sfgProductId,
                    qcNgFound,
                    ng_type || null,
                    notes || `Temuan NG saat QC Gate WIP -> SFG (Batch Induk #${id})`,
                    ngRowStatus
                ]
            );
            const ngChildOutputId = ngChildRes.insertId;

            ngDisposalResult = await stockService.createLinkedNgRecord(connection, {
                productId: wipProductId,
                warehouseId: qcWhId,
                qty: qcNgFound,
                condition: ngStockCond,
                sourceType: 'QC_Gate',
                sourceId: ngChildOutputId,
                workOrderId: pro.wo_id || null,
                actionTaken: effectiveNgAction,
                reason: ng_type || 'NG Cek QC Gate (WIP -> SFG)',
                notes: notes || `QC Gate Batch #${id} → #${ngChildOutputId}`,
                processedBy: req.user?.name || 'QC Inspector',
                userId: req.user?.id || 1,
                addStockToWarehouse: true,
                autoCrush: Boolean(auto_crush && effectiveNgAction === 'Sent_To_Crusher' && regrind_product_id && Number(qty_regrind_resin || 0) > 0),
                regrindProductId: regrind_product_id ? Number(regrind_product_id) : null,
                qtyRegrindResin: Number(qty_regrind_resin || 0)
            });

            if (ngDisposalResult?.disposalId) {
                await connection.execute(
                    'UPDATE production_outputs SET ng_disposal_id = ? WHERE id = ?',
                    [ngDisposalResult.disposalId, ngChildOutputId]
                );
            }
            finalStatus = 'Verified_QC';
        } else {
            // Entire inspected qty is either OK (Verified_QC) or NG (PENDING_REPAIR / Rejected)
            await connection.execute(
                `UPDATE production_outputs
                 SET wip_product_id = ?, sfg_product_id = ?, qty_ok = ?, qty_ng = ?, ng_type = ?, notes = ?, status = ?, updated_at = NOW()
                 WHERE id = ?`,
                [
                    wipProductId,
                    sfgProductId,
                    newQtyOk,
                    oldQtyNg + qcNgFound,
                    ng_type !== undefined ? ng_type : prodOutput.ng_type,
                    notes !== undefined ? notes : prodOutput.notes,
                    finalStatus,
                    id
                ]
            );

            if (qcNgFound > 0) {
                ngDisposalResult = await stockService.createLinkedNgRecord(connection, {
                    productId: wipProductId,
                    warehouseId: qcWhId,
                    qty: qcNgFound,
                    condition: ngStockCond,
                    sourceType: 'QC_Gate',
                    sourceId: Number(id),
                    workOrderId: pro.wo_id || null,
                    actionTaken: effectiveNgAction,
                    reason: ng_type || 'NG Cek QC Gate (WIP -> SFG)',
                    notes: notes || `QC Gate Batch #${id}`,
                    processedBy: req.user?.name || 'QC Inspector',
                    userId: req.user?.id || 1,
                    addStockToWarehouse: true,
                    autoCrush: Boolean(auto_crush && effectiveNgAction === 'Sent_To_Crusher' && regrind_product_id && Number(qty_regrind_resin || 0) > 0),
                    regrindProductId: regrind_product_id ? Number(regrind_product_id) : null,
                    qtyRegrindResin: Number(qty_regrind_resin || 0)
                });
                if (ngDisposalResult?.disposalId) {
                    await connection.execute(
                        'UPDATE production_outputs SET ng_disposal_id = ? WHERE id = ?',
                        [ngDisposalResult.disposalId, id]
                    );
                }
            }
        }

        if (finalStatus === 'PENDING_REPAIR' || (newQtyOk === 0 && ngRowStatus === 'PENDING_REPAIR')) {
            await connection.execute(
                `UPDATE planning_produksi SET status = 'Menunggu Perbaikan', updated_at = NOW() WHERE id = ?`,
                [prodOutput.pro_id]
            );
        }

        const diffOkFromOriginal = newQtyOk - oldQtyOk;
        if (diffOkFromOriginal !== 0) {
            await connection.execute(
                `UPDATE planning_produksi SET actual_qty = GREATEST(0, actual_qty + ?), updated_at = NOW() WHERE id = ?`,
                [diffOkFromOriginal, prodOutput.pro_id]
            );
        }

        await connection.commit();
        return res.json({
            success: true,
            message: ngDisposalResult
                ? `Verifikasi QC Gate berhasil (${newQtyOk} OK${isWipToSfgConversion ? ' → SFG' : ''}, ${qcNgFound} NG tercatat: ${ngDisposalResult.referenceNo}).`
                : `QC Verification completed successfully with status: ${finalStatus}`,
            ng_disposal: ngDisposalResult
        });

    } catch (error) {
        await connection.rollback();
        console.error('qcVerification Error:', error);
        res.status(500).json({ message: error.message });
    } finally {
        connection.release();
    }
};

exports.verifyMoldingDefect = async (req, res) => {
    const connection = await db.getConnection();
    try {
        await connection.beginTransaction();
        const { id } = req.params; // production_output_id
        const { ng_type, notes } = req.body;

        // 1. Fetch production output
        const [poRows] = await connection.execute('SELECT * FROM production_outputs WHERE id = ?', [id]);
        if (poRows.length === 0) {
            return res.status(404).json({ message: 'Production Output not found' });
        }
        const prodOutput = poRows[0];

        // Update status of production output to Verified_QC
        await connection.execute(
            `UPDATE production_outputs 
             SET status = 'Verified_QC', ng_type = ?, notes = ?, updated_at = NOW() 
             WHERE id = ?`,
            [ng_type || prodOutput.ng_type, notes || prodOutput.notes, id]
        );

        // Find all related material_issuance_replacements and release them from PENDING_QC to PENDING
        await connection.execute(
            `UPDATE material_issuance_replacements 
             SET status = 'PENDING', updated_at = NOW() 
             WHERE production_output_id = ? AND status = 'PENDING_QC'`,
            [id]
        );

        await connection.commit();
        return res.json({ success: true, message: 'NG Molding verified successfully. Replacement tickets released.' });

    } catch (error) {
        await connection.rollback();
        console.error('verifyMoldingDefect Error:', error);
        res.status(500).json({ message: error.message });
    } finally {
        connection.release();
    }
};

exports.receiveFinishedGoods = async (req, res) => {
    const connection = await db.getConnection();
    try {
        await connection.beginTransaction();
        const { id } = req.params; // production_output_id
        const { qty_received } = req.body;

        if (qty_received === undefined || isNaN(parseInt(qty_received)) || parseInt(qty_received) < 0) {
            return res.status(400).json({ message: 'Valid qty_received is required' });
        }

        const qtyReceived = parseInt(qty_received);

        // Fetch production output
        const [poRows] = await connection.execute('SELECT * FROM production_outputs WHERE id = ?', [id]);
        if (poRows.length === 0) {
            return res.status(404).json({ message: 'Production Output not found' });
        }
        const prodOutput = poRows[0];

        if (prodOutput.status !== 'Verified_QC') {
            return res.status(400).json({ message: 'Only Verified_QC production outputs can be received into Finished Goods' });
        }

        // Fetch product ID & code from PrO / Work Order
        const [proRows] = await connection.execute(`
            SELECT pro.product_id, pro.wo_id, wo.parent_product_id,
                   p.product_code as pro_product_code, wo_p.product_code as wo_product_code
            FROM planning_produksi pro
            LEFT JOIN products p ON pro.product_id = p.id
            LEFT JOIN work_orders wo ON pro.wo_id = wo.id
            LEFT JOIN products wo_p ON wo.parent_product_id = wo_p.id
            WHERE pro.id = ?`, [prodOutput.pro_id]);

        if (proRows.length === 0) {
            return res.status(404).json({ message: 'Associated Planning Produksi not found' });
        }
        
        const productId = prodOutput.sfg_product_id || proRows[0].product_id || proRows[0].parent_product_id;
        const finishedGoodCode = proRows[0].pro_product_code || proRows[0].wo_product_code;

        if (!productId) {
            return res.status(400).json({ message: 'Product ID not found on associated Work Order or Planning Produksi' });
        }

        // Calculate Finished Good unit cost based on BOM components' HPP in Gudang Produksi (WH=2)
        const unitCost = await calculateFinishedGoodBOMCost(connection, finishedGoodCode);

        // Find finished goods warehouse (WHFG)
        let whfgId = 3; // default fallback
        const [whfgRows] = await connection.execute(
            "SELECT id FROM warehouses WHERE code LIKE '%FG%' OR name LIKE '%Finished%' LIMIT 1"
        );
        if (whfgRows.length > 0) whfgId = whfgRows[0].id;

        // Deduct SFG/FG stock from Gudang QC Gate (WH=7, fallback to legacy PROD WH=2) and add to WHFG
        const [qcWhRows] = await connection.execute(
            "SELECT id FROM warehouses WHERE id = 7 OR UPPER(short_name) = 'QC' OR code = '007' ORDER BY (id = 7) DESC LIMIT 1"
        );
        const qcWhId = qcWhRows.length > 0 ? Number(qcWhRows[0].id) : 7;
        const [qcAvailRows] = await connection.execute(
            `SELECT COALESCE(SUM(qty_stock), 0) as qty FROM warehouse_stocks
             WHERE product_id = ? AND warehouse_id = ? AND COALESCE(stock_condition, 'OK') = 'OK'`,
            [productId, qcWhId]
        );
        const sourceWhId = Number(qcAvailRows[0]?.qty || 0) >= qtyReceived ? qcWhId : 2;
        await deductStock(connection, productId, sourceWhId, qtyReceived);
        await addStock(connection, productId, whfgId, qtyReceived, unitCost);

        // Post GL journal for WIP/SFG -> WHFG inventory transfer when unitCost > 0
        await stockService.postWipToFgJournal(connection, {
            outputId: id,
            referenceNo: `OUT-${id}`,
            totalValue: Number(qtyReceived) * Number(unitCost || 0),
            description: `Penerimaan Barang Jadi ke WHFG dari Output #${id} (${qtyReceived} Pcs)`,
            userId: req.user?.id || 1
        });

        // Update production output status to Received_FG and save actual received quantity
        await connection.execute(
            `UPDATE production_outputs SET status = 'Received_FG', qty_received = ?, updated_at = NOW() WHERE id = ?`,
            [qtyReceived, id]
        );

        // Check if Work Order target qty is completed, and if so, update status to 'Selesai'
        const woId = proRows[0].wo_id;
        if (woId) {
            const [woRows] = await connection.execute(
                'SELECT target_qty FROM work_orders WHERE id = ?',
                [woId]
            );
            if (woRows.length > 0) {
                const targetQty = Number(woRows[0].target_qty || 0);
                
                // Sum all qty_received for this work order
                const [sumRows] = await connection.execute(
                    `SELECT SUM(po.qty_received) as total_received
                     FROM production_outputs po
                     JOIN planning_produksi pro ON po.pro_id = pro.id
                     WHERE pro.wo_id = ? AND po.status = 'Received_FG'`,
                    [woId]
                );
                const totalReceived = Number(sumRows[0].total_received || 0);
                if (totalReceived >= targetQty) {
                    await connection.execute(
                        "UPDATE work_orders SET status = 'Selesai', updated_at = NOW() WHERE id = ?",
                        [woId]
                    );
                }
            }
        }

        await connection.commit();
        return res.json({ success: true, message: `Finished Goods received successfully: ${qtyReceived} Pcs` });

    } catch (error) {
        await connection.rollback();
        console.error('receiveFinishedGoods Error:', error);
        res.status(500).json({ message: error.message });
    } finally {
        connection.release();
    }
};

exports.getCrusherLogs = async (req, res) => {
    try {
        const [rows] = await db.query(`
            SELECT cl.*, p.product_name, p.product_code, pro.pro_code
            FROM crusher_logs cl
            LEFT JOIN products p ON cl.component_product_id = p.id
            JOIN production_outputs po ON cl.production_output_id = po.id
            JOIN planning_produksi pro ON po.pro_id = pro.id
            ORDER BY cl.id DESC
        `);
        return res.json({ success: true, data: serialize(rows) });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

async function calculateFinishedGoodBOMCost(connection, finishedGoodCode) {
    if (!finishedGoodCode) return 0;
    try {
        // 1. Find active BOM
        const [bomRows] = await connection.execute(
            'SELECT id, finished_good_qty FROM boms WHERE finished_good_code = ? AND status = "Aktif" LIMIT 1',
            [finishedGoodCode]
        );
        if (bomRows.length === 0) return 0;
        
        const bom = bomRows[0];
        const bomQty = Number(bom.finished_good_qty || 1);

        // 2. Fetch all items in this BOM
        const [items] = await connection.execute(
            'SELECT product_code, qty FROM bom_items WHERE bom_id = ?',
            [bom.id]
        );

        let totalMaterialCost = 0;
        for (const item of items) {
            // Find product ID & standard price fallback
            const [prodRows] = await connection.execute(
                'SELECT id, product_price FROM products WHERE product_code = ? LIMIT 1',
                [item.product_code]
            );
            if (prodRows.length > 0) {
                const productId = prodRows[0].id;
                // Get current HPP in Gudang Produksi (warehouse_id = 2)
                const [stockRows] = await connection.execute(
                    'SELECT hpp FROM warehouse_stocks WHERE product_id = ? AND warehouse_id = 2 LIMIT 1',
                    [productId]
                );
                const hppInProd = stockRows.length > 0 ? Number(stockRows[0].hpp || 0) : Number(prodRows[0].product_price || 0);
                totalMaterialCost += Number(item.qty || 0) * hppInProd;
            }
        }

        return bomQty > 0 ? (totalMaterialCost / bomQty) : 0;
    } catch (err) {
        console.error('Error in calculateFinishedGoodBOMCost:', err);
        return 0;
    }
}

exports.getReplacements = async (req, res) => {
    try {
        const [rows] = await db.query(`
            SELECT mir.*, 
                   p.product_name, p.product_code, p.product_unit,
                   wo.reference as wo_reference
            FROM material_issuance_replacements mir
            JOIN products p ON mir.product_id = p.id
            JOIN work_orders wo ON mir.wo_id = wo.id
            ORDER BY mir.id DESC
        `);
        return res.json({ success: true, data: serialize(rows) });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

exports.getVendorClaims = async (req, res) => {
    try {
        const [rows] = await db.query(`
            SELECT vc.*, 
                   p.product_name, p.product_code, p.product_unit,
                   po.qty_ng as parent_qty_ng,
                   pro.pro_code
            FROM vendor_claims vc
            JOIN products p ON vc.product_id = p.id
            JOIN production_outputs po ON vc.production_output_id = po.id
            JOIN planning_produksi pro ON po.pro_id = pro.id
            ORDER BY vc.id DESC
        `);
        return res.json({ success: true, data: serialize(rows) });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

exports.shipReplacement = async (req, res) => {
    const connection = await db.getConnection();
    try {
        await connection.beginTransaction();
        const { id } = req.params; // replacement ticket ID
        const { barcode, supplier_id } = req.body; // option for barcode verification and vendor selection

        // 1. Fetch replacement ticket
        const [replRows] = await connection.execute(
            'SELECT * FROM material_issuance_replacements WHERE id = ?',
            [id]
        );
        if (replRows.length === 0) {
            return res.status(404).json({ message: 'Replacement ticket not found' });
        }
        const ticket = replRows[0];

        if (ticket.status !== 'PENDING') {
            return res.status(400).json({ message: 'Ticket is already processed' });
        }

        // 2. Fetch product details
        const [pRows] = await connection.execute(
            'SELECT product_code FROM products WHERE id = ?',
            [ticket.product_id]
        );
        if (pRows.length === 0) {
            return res.status(400).json({ message: 'Product not found' });
        }
        const productCode = pRows[0].product_code;

        // 3. Optional Barcode Validation
        if (barcode) {
            const parts = barcode.split('|');
            if (parts.length < 3) {
                return res.status(400).json({ message: 'Invalid barcode format. Expected [Code]|[Lot]|[Qty]' });
            }
            const [scannedCode, , scannedQtyStr] = parts;
            const scannedQty = Number(scannedQtyStr) || 0;

            if (scannedCode.toUpperCase() !== productCode.toUpperCase()) {
                return res.status(400).json({ message: `Barcode mismatch. Scanned: ${scannedCode}, Expected: ${productCode}` });
            }
            if (scannedQty < Number(ticket.qty_requested)) {
                return res.status(400).json({ message: `Scanned quantity (${scannedQty}) is less than requested (${ticket.qty_requested})` });
            }
        }

        // Check if product has mapped suppliers
        const [suppliersForProduct] = await connection.execute(
            'SELECT id FROM product_suppliers WHERE product_id = ? LIMIT 1',
            [ticket.product_id]
        );
        const isMultiVendor = suppliersForProduct.length > 0;

        if (isMultiVendor && !supplier_id) {
            return res.status(400).json({ message: 'Product has multi-vendor mapped but no specific vendor was selected for replacement shipping.' });
        }
        const finalSupplierId = isMultiVendor ? Number(supplier_id) : null;

        // Fetch HPP of the vendor stock in MATKOM (warehouse 1)
        const [stockRows] = await connection.execute(
            `SELECT hpp FROM warehouse_stocks 
             WHERE product_id = ? AND warehouse_id = 1 
             AND (supplier_id = ? OR (supplier_id IS NULL AND ? IS NULL)) LIMIT 1`,
            [ticket.product_id, finalSupplierId, finalSupplierId]
        );
        const hppMatkom = stockRows.length > 0 ? Number(stockRows[0].hpp || 0) : 0;

        // 4. Deduct stock from MATKOM (WH 1) and Add stock to Gudang Produksi (WH 2)
        const qty = Number(ticket.qty_requested);
        await deductStock(connection, ticket.product_id, 1, qty, finalSupplierId);
        await addStock(connection, ticket.product_id, 2, qty, hppMatkom, null);

        // 5. Update previous material realization (material_issuance_details)
        const [issuanceRows] = await connection.execute(
            `SELECT id FROM material_issuances 
             WHERE work_order_id = ? AND status = 'Issued' 
             ORDER BY id DESC LIMIT 1`,
            [ticket.wo_id]
        );
        
        let targetIssuanceId = null;
        if (issuanceRows.length > 0) {
            targetIssuanceId = issuanceRows[0].id;
        } else {
            // fallback to any latest issuance for this WO if no 'Issued' one exists
            const [anyIssuanceRows] = await connection.execute(
                `SELECT id FROM material_issuances 
                 WHERE work_order_id = ? 
                 ORDER BY id DESC LIMIT 1`,
                [ticket.wo_id]
            );
            if (anyIssuanceRows.length > 0) {
                targetIssuanceId = anyIssuanceRows[0].id;
            }
        }

        if (targetIssuanceId) {
            // Check if details exist for this product and vendor
            const [detailRows] = await connection.execute(
                `SELECT id FROM material_issuance_details 
                 WHERE issuance_id = ? AND product_id = ? 
                 AND (supplier_id = ? OR (supplier_id IS NULL AND ? IS NULL)) LIMIT 1`,
                [targetIssuanceId, ticket.product_id, finalSupplierId, finalSupplierId]
            );

            if (detailRows.length > 0) {
                await connection.execute(
                    `UPDATE material_issuance_details 
                     SET qty_to_issue = qty_to_issue + ?, updated_at = NOW() 
                     WHERE id = ?`,
                    [qty, detailRows[0].id]
                );
            } else {
                await connection.execute(
                    `INSERT INTO material_issuance_details 
                        (issuance_id, product_id, supplier_id, qty_to_issue, created_at, updated_at) 
                     VALUES (?, ?, ?, ?, NOW(), NOW())`,
                    [targetIssuanceId, ticket.product_id, finalSupplierId, qty]
                );
            }

            // Also update work_order_materials.qty_issued
            await connection.execute(
                `UPDATE work_order_materials 
                 SET qty_issued = qty_issued + ?, updated_at = NOW() 
                 WHERE work_order_id = ? AND product_id = ?`,
                [qty, ticket.wo_id, ticket.product_id]
            );
        }

        // 6. Update ticket status to SHIPPED
        await connection.execute(
            "UPDATE material_issuance_replacements SET status = 'SHIPPED', updated_at = NOW() WHERE id = ?",
            [id]
        );

        await connection.commit();
        return res.json({ success: true, message: 'Replacement components shipped to production successfully' });

    } catch (error) {
        await connection.rollback();
        console.error('shipReplacement Error:', error);
        res.status(500).json({ message: error.message });
    } finally {
        connection.release();
    }
};

exports.getCustomerClaims = async (req, res) => {
    try {
        const [rows] = await db.query(`
            SELECT cc.*, 
                   c.customer_name,
                   p.product_name, p.product_code, p.product_unit
            FROM customer_claims cc
            JOIN customers c ON cc.customer_id = c.id
            JOIN products p ON cc.product_id = p.id
            ORDER BY cc.id DESC
        `);
        return res.json({ success: true, data: serialize(rows) });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

exports.createCustomerClaim = async (req, res) => {
    const connection = await db.getConnection();
    try {
        await connection.beginTransaction();
        const { customer_id, product_id, qty_claimed, claim_date, ng_type, notes } = req.body;

        if (!customer_id || !product_id || !qty_claimed || !claim_date) {
            return res.status(400).json({ message: 'Customer ID, Product ID, quantity, and date are required' });
        }

        const now = new Date();
        const year = now.getFullYear().toString().slice(-2);
        const month = String(now.getMonth()+1).padStart(2,'0');
        const prefix = `CLM/EPU/${year}/${month}/`;

        const [latest] = await connection.execute(
            'SELECT claim_code FROM customer_claims WHERE claim_code LIKE ? ORDER BY id DESC LIMIT 1',
            [`CLM/EPU/${year}/%`]
        );

        let sequence = 1;
        if (latest.length > 0) {
            const lastRef = latest[0].claim_code;
            const parts = lastRef.split('/');
            const lastSeqStr = parts[parts.length - 1];
            if (lastSeqStr && !isNaN(parseInt(lastSeqStr))) {
                sequence = parseInt(lastSeqStr) + 1;
            }
        }
        const claimCode = `${prefix}${String(sequence).padStart(4, '0')}`;

        await connection.execute(
            `INSERT INTO customer_claims 
                (claim_code, customer_id, product_id, qty_claimed, claim_date, ng_type, notes, status, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, 'PENDING', NOW(), NOW())`,
            [claimCode, customer_id, product_id, qty_claimed, claim_date, ng_type || null, notes || null]
        );

        await connection.commit();
        return res.status(201).json({
            success: true,
            message: 'Customer claim logged successfully',
            claim_code: claimCode
        });
    } catch (error) {
        await connection.rollback();
        console.error('createCustomerClaim Error:', error);
        res.status(500).json({ message: error.message });
    } finally {
        connection.release();
    }
};

exports.updateCustomerClaimStatus = async (req, res) => {
    try {
        const { id } = req.params;
        const { status } = req.body;

        if (!status) {
            return res.status(400).json({ message: 'Status is required' });
        }

        const [rows] = await db.execute('SELECT id FROM customer_claims WHERE id = ?', [id]);
        if (rows.length === 0) {
            return res.status(404).json({ message: 'Customer claim not found' });
        }

        await db.execute('UPDATE customer_claims SET status = ?, updated_at = NOW() WHERE id = ?', [status, id]);
        return res.json({ success: true, message: 'Customer claim status updated successfully' });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

exports.updateVendorClaimStatus = async (req, res) => {
    try {
        const { id } = req.params;
        const { status } = req.body;

        if (!status) {
            return res.status(400).json({ message: 'Status is required' });
        }

        const [rows] = await db.execute('SELECT id FROM vendor_claims WHERE id = ?', [id]);
        if (rows.length === 0) {
            return res.status(404).json({ message: 'Vendor claim not found' });
        }

        await db.execute('UPDATE vendor_claims SET status = ?, updated_at = NOW() WHERE id = ?', [status, id]);
        return res.json({ success: true, message: 'Vendor claim status updated successfully' });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

exports.deletePlanningProduksi = async (req, res) => {
    const { id } = req.params;
    try {
        const [outputs] = await db.execute('SELECT id FROM production_outputs WHERE pro_id = ? LIMIT 1', [id]);
        if (outputs.length > 0) {
            return res.status(400).json({ success: false, message: 'Tidak dapat menghapus rencana produksi yang sudah memiliki realisasi output/hasil produksi.' });
        }
        await db.execute('DELETE FROM planning_produksi WHERE id = ?', [id]);
        return res.json({ success: true, message: 'Rencana produksi (MPP) berhasil dihapus' });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
};

// ============================================
// Customer Claim Investigation
// ============================================

// GET /api/manufacturing/customer-claims/:id/investigation
exports.getClaimInvestigation = async (req, res) => {
    try {
        const { id } = req.params;
        const [claimRows] = await db.execute(`
            SELECT cc.*, 
                   c.customer_name,
                   p.product_name, p.product_code, p.product_unit, p.product_type
            FROM customer_claims cc
            JOIN customers c ON cc.customer_id = c.id
            JOIN products p ON cc.product_id = p.id
            WHERE cc.id = ?
        `, [id]);

        if (claimRows.length === 0) {
            return res.status(404).json({ message: 'Customer claim tidak ditemukan.' });
        }

        // Get investigation items
        const [items] = await db.execute(`
            SELECT ci.*, 
                   p.product_name, p.product_code, p.product_unit, p.product_type,
                   w.name as destination_warehouse_name
            FROM claim_investigation_items ci
            JOIN products p ON ci.product_id = p.id
            LEFT JOIN warehouses w ON ci.destination_warehouse_id = w.id
            WHERE ci.customer_claim_id = ?
            ORDER BY ci.item_type ASC, ci.id ASC
        `, [id]);

        const claim = claimRows[0];
        claim.investigation_items = items;

        return res.json({ success: true, data: serialize(claim) });
    } catch (error) {
        console.error('getClaimInvestigation Error:', error);
        res.status(500).json({ message: error.message });
    }
};

// POST /api/manufacturing/customer-claims/:id/investigate — Mulai investigasi
exports.startClaimInvestigation = async (req, res) => {
    const connection = await db.getConnection();
    try {
        await connection.beginTransaction();
        const { id } = req.params;

        const [claimRows] = await connection.execute('SELECT * FROM customer_claims WHERE id = ?', [id]);
        if (claimRows.length === 0) {
            return res.status(404).json({ message: 'Customer claim tidak ditemukan.' });
        }

        // Update status to In_Progress
        await connection.execute(
            'UPDATE customer_claims SET investigation_status = "In_Progress", investigated_by = ?, updated_at = NOW() WHERE id = ?',
            [req.user?.name || req.user?.username || 'System', id]
        );

        await connection.commit();
        return res.json({ success: true, message: 'Investigasi claim dimulai.' });
    } catch (error) {
        await connection.rollback();
        console.error('startClaimInvestigation Error:', error);
        res.status(500).json({ message: error.message });
    } finally {
        connection.release();
    }
};

// POST /api/manufacturing/customer-claims/:id/sort-items — Sortir item claim (WIP vs Komponen)
exports.sortClaimItems = async (req, res) => {
    const connection = await db.getConnection();
    try {
        await connection.beginTransaction();
        const { id } = req.params;
        const { items } = req.body;
        // items = [ { product_id, item_type (WIP/Component/Raw_Material), qty_inspected, qty_ok, qty_ng, ng_action, notes } ]

        if (!items || !Array.isArray(items) || items.length === 0) {
            return res.status(400).json({ message: 'Harap isi data item yang disortir.' });
        }

        const [claimRows] = await connection.execute('SELECT * FROM customer_claims WHERE id = ?', [id]);
        if (claimRows.length === 0) {
            return res.status(404).json({ message: 'Customer claim tidak ditemukan.' });
        }

        // Delete existing items (re-sort)
        await connection.execute('DELETE FROM claim_investigation_items WHERE customer_claim_id = ?', [id]);

        let totalOk = 0;
        let totalNg = 0;

        for (const item of items) {
            const { product_id, item_type, qty_inspected, qty_ok, qty_ng, ng_action, destination_warehouse_id, notes } = item;

            await connection.execute(`
                INSERT INTO claim_investigation_items 
                (customer_claim_id, product_id, item_type, qty_inspected, qty_ok, qty_ng, ng_action, destination_warehouse_id, notes, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NOW(), NOW())
            `, [
                id, product_id, item_type || 'WIP',
                qty_inspected || 0, qty_ok || 0, qty_ng || 0,
                ng_action || null, destination_warehouse_id || null, notes || null
            ]);

            totalOk += (qty_ok || 0);
            totalNg += (qty_ng || 0);
        }

        // Update claim totals
        await connection.execute(
            'UPDATE customer_claims SET qty_ok = ?, qty_ng = ?, investigation_status = "In_Progress", updated_at = NOW() WHERE id = ?',
            [totalOk, totalNg, id]
        );

        await connection.commit();
        return res.json({ success: true, message: `Sortir berhasil: ${totalOk} OK, ${totalNg} NG dari ${items.length} item.` });
    } catch (error) {
        await connection.rollback();
        console.error('sortClaimItems Error:', error);
        res.status(500).json({ message: error.message });
    } finally {
        connection.release();
    }
};

// POST /api/manufacturing/customer-claims/:id/complete — Selesaikan investigasi & proses stok
exports.completeClaimInvestigation = async (req, res) => {
    const connection = await db.getConnection();
    try {
        await connection.beginTransaction();
        const { id } = req.params;

        const [claimRows] = await connection.execute('SELECT * FROM customer_claims WHERE id = ?', [id]);
        if (claimRows.length === 0) {
            return res.status(404).json({ message: 'Customer claim tidak ditemukan.' });
        }

        const [items] = await connection.execute('SELECT * FROM claim_investigation_items WHERE customer_claim_id = ?', [id]);
        if (items.length === 0) {
            return res.status(400).json({ message: 'Belum ada data sortir item. Lakukan sortir terlebih dahulu.' });
        }

        // Helper function for stock adjustment via unified stockService
        const adjustStock = async (productId, warehouseId, qty, condition = 'OK', supplierId = null) => {
            await stockService.adjustWarehouseStock(connection, {
                productId,
                warehouseId,
                qty,
                condition,
                supplierId
            });
        };

        // Process each item
        for (const item of items) {
            // OK items: return to appropriate warehouse as normal stock
            if (item.qty_ok > 0) {
                const destWarehouse = item.destination_warehouse_id || (item.item_type === 'WIP' ? 3 : 1);
                // Remove from quarantine in FG (warehouse 3)
                await adjustStock(item.product_id, 3, -item.qty_ok, 'Quarantine');
                // Add to destination warehouse as OK stock
                await adjustStock(item.product_id, destWarehouse, item.qty_ok, 'OK');
            }

            // NG items: process based on ng_action (NG Total -> Crusher/Disposal vs Repair -> PROD Hold)
            if (item.qty_ng > 0 && item.ng_action) {
                const ngActionLower = String(item.ng_action).toLowerCase();
                if (item.ng_action === 'Return_To_Stock') {
                    await adjustStock(item.product_id, 3, -item.qty_ng, 'Quarantine');
                    await adjustStock(item.product_id, 1, item.qty_ng, 'NG');
                } else if (ngActionLower.includes('rework') || ngActionLower.includes('repair')) {
                    // Dapat di-repair: pindahkan dari WHFG Karantina (3) -> Hold Produksi (2) & buat tiket ng_disposals Rework
                    await adjustStock(item.product_id, 3, -item.qty_ng, 'Quarantine');
                    await stockService.createLinkedNgRecord(connection, {
                        productId: item.product_id,
                        warehouseId: 2,
                        qty: item.qty_ng,
                        condition: 'Hold',
                        sourceType: 'Customer_Claim',
                        sourceId: Number(id),
                        actionTaken: 'Rework',
                        reason: item.notes || `Repair hasil investigasi Quality Claim ${claimRows[0]?.claim_code || id}`,
                        processedBy: req.user?.name || 'Quality Control',
                        userId: req.user?.id || 1,
                        addStockToWarehouse: true
                    });
                } else if (ngActionLower.includes('crusher') || ngActionLower.includes('dispos')) {
                    const resolvedAction = ngActionLower.includes('dispos') ? 'Disposed' : 'Sent_To_Crusher';
                    // Pastikan terhubung ke ng_disposals (ambil stok Karantina di WHFG 3 saat diselesaikan)
                    await stockService.createLinkedNgRecord(connection, {
                        productId: item.product_id,
                        warehouseId: 3,
                        qty: item.qty_ng,
                        condition: 'Quarantine',
                        sourceType: 'Customer_Claim',
                        sourceId: Number(id),
                        actionTaken: resolvedAction,
                        reason: item.notes || `NG Total hasil investigasi Quality Claim ${claimRows[0]?.claim_code || id}`,
                        processedBy: req.user?.name || 'Quality Control',
                        userId: req.user?.id || 1,
                        addStockToWarehouse: false
                    });
                }
            }
        }

        // Update claim status
        await connection.execute(
            'UPDATE customer_claims SET investigation_status = "Completed", status = "INVESTIGATED", updated_at = NOW() WHERE id = ?',
            [id]
        );

        await connection.commit();
        return res.json({ success: true, message: 'Investigasi claim selesai. Stok telah diperbarui.' });
    } catch (error) {
        await connection.rollback();
        console.error('completeClaimInvestigation Error:', error);
        res.status(500).json({ message: error.message });
    } finally {
        connection.release();
    }
};
