const express = require('express');
const router = express.Router();
const cashBank = require('../controllers/cashBankController');
const auth = require('../middleware/auth');

router.get('/cash-transactions', auth, cashBank.getCashTransactions);
router.post('/cash-transactions', auth, cashBank.createCashTransaction);
router.get('/cash-transactions/:id', auth, cashBank.getCashTransactionById);
router.delete('/cash-transactions/:id', auth, cashBank.deleteCashTransaction);

router.get('/bank-reconciliations/preview', auth, cashBank.getReconciliationPreview);
router.get('/bank-reconciliations', auth, cashBank.getReconciliations);
router.post('/bank-reconciliations', auth, cashBank.createReconciliation);
router.delete('/bank-reconciliations/:id', auth, cashBank.deleteReconciliation);

module.exports = router;
