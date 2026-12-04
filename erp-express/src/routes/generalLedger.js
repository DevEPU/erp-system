const express = require('express');
const router = express.Router();
const gl = require('../controllers/generalLedgerController');
const auth = require('../middleware/auth');

// COA (Akun GL)
router.get('/accounts', auth, gl.getAccounts);
router.post('/accounts', auth, gl.createAccount);
router.put('/accounts/:id', auth, gl.updateAccount);
router.delete('/accounts/:id', auth, gl.deleteAccount);

// GL Kategori
router.get('/categories', auth, gl.getCategories);
router.post('/categories', auth, gl.createCategory);
router.put('/categories/:id', auth, gl.updateCategory);
router.delete('/categories/:id', auth, gl.deleteCategory);

// Cost Center
router.get('/cost-centers', auth, gl.getCostCenters);
router.post('/cost-centers', auth, gl.createCostCenter);
router.put('/cost-centers/:id', auth, gl.updateCostCenter);
router.delete('/cost-centers/:id', auth, gl.deleteCostCenter);

// Budgeting GL & CC
router.get('/budgeting', auth, gl.getBudgets);
router.post('/budgeting', auth, gl.createBudget);
router.put('/budgeting/:id', auth, gl.updateBudget);
router.delete('/budgeting/:id', auth, gl.deleteBudget);

router.get('/budgeting-cc', auth, gl.getBudgetingCC);
router.post('/budgeting-cc', auth, gl.createBudgetingCC);
router.put('/budgeting-cc/:id', auth, gl.updateBudgetingCC);
router.delete('/budgeting-cc/:id', auth, gl.deleteBudgetingCC);

// Rumus Rasio Keuangan
router.get('/ratios', auth, gl.getRatios);
router.post('/ratios', auth, gl.createRatio);
router.put('/ratios/:id', auth, gl.updateRatio);
router.delete('/ratios/:id', auth, gl.deleteRatio);

// GL Templates & Account Mappings
router.get('/templates', auth, gl.getTemplates);
router.post('/templates', auth, gl.createTemplate);
router.put('/templates/:id', auth, gl.updateTemplate);
router.delete('/templates/:id', auth, gl.deleteTemplate);
router.get('/mappings', auth, gl.getMappings);
router.put('/mappings', auth, gl.updateMappings);

// Transaksi GL (Journal Entries)
router.get('/transactions', auth, gl.getTransactions);
router.post('/transactions', auth, gl.createTransaction);
router.get('/transactions/:id', auth, gl.getTransactionById);
router.put('/transactions/:id', auth, gl.updateTransaction);
router.delete('/transactions/:id', auth, gl.deleteTransaction);

// Financial Statements & Buku Besar
router.get('/ledger', auth, gl.getLedger);
router.get('/trial-balance', auth, gl.getTrialBalance);
router.get('/profit-loss', auth, gl.getProfitLoss);
router.get('/balance-sheet', auth, gl.getBalanceSheet);
router.get('/cash-flow', auth, gl.getCashFlow);

module.exports = router;
