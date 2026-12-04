const { AsyncLocalStorage } = require('async_hooks');

const als = new AsyncLocalStorage();

const IGNORED_TABLES = new Set([
    'approval_requests',
    'approval_request_logs',
    'approval_rules',
    'approval_rule_levels',
    'approval_rule_users',
    'approval_types',
    'activity_logs',
    'error_logs',
    'mpp_change_requests',
    'product_change_requests'
]);

function runWithContext(initialState, fn) {
    return als.run({
        userId: initialState.userId || null,
        method: initialState.method || 'GET',
        path: initialState.path || '',
        mutations: [],
        manualApprovalKeys: new Set()
    }, fn);
}

function getContext() {
    return als.getStore() || null;
}

function setContextUser(userId) {
    const store = als.getStore();
    if (store && userId) {
        store.userId = userId;
    }
}

function markManualApproval(targetKey, recordId) {
    const store = als.getStore();
    if (!store || !targetKey || !recordId) return;
    store.manualApprovalKeys.add(`${String(targetKey)}:${String(recordId)}`);
}

function isManualApproval(targetKey, recordId) {
    const store = als.getStore();
    if (!store || !targetKey || !recordId) return false;
    return store.manualApprovalKeys.has(`${String(targetKey)}:${String(recordId)}`);
}

function inspectAndRecordSql(sql, params, result) {
    const store = als.getStore();
    if (!store || typeof sql !== 'string') return;
    if (store.method !== 'POST' && store.method !== 'PUT' && store.method !== 'PATCH') return;

    const trimmed = sql.trim();

    // Detect INSERT INTO `table` or INSERT INTO table
    const insertMatch = trimmed.match(/^INSERT\s+(?:IGNORE\s+)?INTO\s+`?([a-zA-Z0-9_]+)`?/i);
    if (insertMatch) {
        const table = insertMatch[1];
        if (!IGNORED_TABLES.has(table) && result && result.insertId && Number(result.insertId) > 0) {
            store.mutations.push({
                op: 'insert',
                table,
                id: Number(result.insertId)
            });
        }
        return;
    }

    // Detect UPDATE `table` SET ... WHERE id = ? (or id = 123)
    const updateMatch = trimmed.match(/^UPDATE\s+`?([a-zA-Z0-9_]+)`?\s+SET\s+/i);
    if (updateMatch) {
        const table = updateMatch[1];
        if (IGNORED_TABLES.has(table)) return;
        const whereIdParamMatch = trimmed.match(/WHERE\s+(?:`?[a-zA-Z0-9_]+`?\.)?`?id`?\s*=\s*\?/i);
        if (whereIdParamMatch && Array.isArray(params) && params.length > 0) {
            const qBeforeWhere = trimmed.slice(0, whereIdParamMatch.index);
            const paramIndex = (qBeforeWhere.match(/\?/g) || []).length;
            const targetId = Number(params[paramIndex]);
            if (targetId > 0) {
                store.mutations.push({
                    op: 'update',
                    table,
                    id: targetId
                });
            }
            return;
        }
        const whereIdLiteralMatch = trimmed.match(/WHERE\s+(?:`?[a-zA-Z0-9_]+`?\.)?`?id`?\s*=\s*(\d+)/i);
        if (whereIdLiteralMatch) {
            const targetId = Number(whereIdLiteralMatch[1]);
            if (targetId > 0) {
                store.mutations.push({
                    op: 'update',
                    table,
                    id: targetId
                });
            }
        }
    }
}

module.exports = {
    runWithContext,
    getContext,
    setContextUser,
    markManualApproval,
    isManualApproval,
    inspectAndRecordSql
};
