const express = require('express');
const { authenticate } = require('../middleware/auth');
const creditEngine = require('../services/credit-engine');

const router = express.Router();

// GET /credits/balance - Current credit balance
router.get('/balance', authenticate, async (req, res, next) => {
  try {
    const balance = await creditEngine.getBalance(req.user.id);
    res.json({ balance });
  } catch (err) {
    next(err);
  }
});

// GET /credits/history - Credit ledger history
router.get('/history', authenticate, async (req, res, next) => {
  try {
    const { limit = 20, offset = 0 } = req.query;
    const history = await creditEngine.getHistory(req.user.id, parseInt(limit), parseInt(offset));
    const balance = await creditEngine.getBalance(req.user.id);
    res.json({ balance, history });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
