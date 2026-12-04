const express = require('express');
const router = express.Router();
const ext = require('../controllers/purchaseExtendedController');
const auth = require('../middleware/auth');

router.get('/import-expenses', auth, ext.getImportExpenses);
router.post('/import-expenses', auth, ext.createImportExpense);
router.delete('/import-expenses/:id', auth, ext.deleteImportExpense);

router.get('/ap-payment-requests', auth, ext.getPaymentRequests);
router.post('/ap-payment-requests', auth, ext.createPaymentRequest);
router.patch('/ap-payment-requests/:id/status', auth, ext.updatePaymentRequestStatus);
router.delete('/ap-payment-requests/:id', auth, ext.deletePaymentRequest);

router.get('/purchase-returns', auth, ext.getPurchaseReturns);
router.post('/purchase-returns', auth, ext.createPurchaseReturn);
router.delete('/purchase-returns/:id', auth, ext.deletePurchaseReturn);

router.get('/transaksi-ap', auth, ext.getTransaksiAp);
router.get('/ap-journals', auth, ext.getApJournals);
router.get('/purchase-journals', auth, ext.getPurchaseJournals);
router.get('/import-expense-journals', auth, ext.getImportExpenseJournals);

module.exports = router;
