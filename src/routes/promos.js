const express = require('express');
const db = require('../config/database');
const { authenticate, requireRole } = require('../middleware/auth');
const creditEngine = require('../services/credit-engine');

const router = express.Router();

// POST /promos/redeem - Redeem a promo code
router.post('/redeem', authenticate, async (req, res, next) => {
  try {
    const { code } = req.body;
    if (!code) return res.status(400).json({ error: 'Promo code required' });

    const promo = await db.query(
      `SELECT * FROM promo_codes
       WHERE code = $1 AND is_active = true
       AND valid_from <= NOW()
       AND (valid_until IS NULL OR valid_until > NOW())`,
      [code.toUpperCase()]
    );

    if (promo.rows.length === 0) {
      return res.status(404).json({ error: 'Invalid or expired promo code' });
    }

    const p = promo.rows[0];

    // Check max uses
    if (p.max_uses && p.current_uses >= p.max_uses) {
      return res.status(400).json({ error: 'Promo code has reached its usage limit' });
    }

    // Check if already redeemed by this user
    const existing = await db.query(
      'SELECT 1 FROM promo_redemptions WHERE promo_code_id = $1 AND user_id = $2',
      [p.id, req.user.id]
    );
    if (existing.rows.length > 0) {
      return res.status(400).json({ error: 'You have already used this promo code' });
    }

    // Check first_purchase_only
    if (p.first_purchase_only) {
      const hasSub = await db.query(
        'SELECT 1 FROM subscriptions WHERE user_id = $1',
        [req.user.id]
      );
      if (hasSub.rows.length > 0) {
        return res.status(400).json({ error: 'This promo is for new subscribers only' });
      }
    }

    // Apply promo
    if (p.type === 'credits') {
      await creditEngine.addPromoCredits(req.user.id, p.value, p.id);
    }

    // Record redemption
    await db.query(
      'INSERT INTO promo_redemptions (promo_code_id, user_id) VALUES ($1, $2)',
      [p.id, req.user.id]
    );
    await db.query(
      'UPDATE promo_codes SET current_uses = current_uses + 1 WHERE id = $1',
      [p.id]
    );

    const balance = await creditEngine.getBalance(req.user.id);

    res.json({
      message: `Promo code applied! ${p.type === 'credits' ? `${p.value} credits added.` : 'Discount applied.'}`,
      credit_balance: balance,
    });
  } catch (err) {
    next(err);
  }
});

// --- Admin Routes ---

// GET /promos - List all promo codes (admin)
router.get('/', authenticate, requireRole('admin'), async (req, res, next) => {
  try {
    const result = await db.query('SELECT * FROM promo_codes ORDER BY created_at DESC');
    res.json({ promos: result.rows });
  } catch (err) {
    next(err);
  }
});

// POST /promos - Create promo code (admin)
router.post('/', authenticate, requireRole('admin'), async (req, res, next) => {
  try {
    const { code, type, value, max_uses, valid_from, valid_until, first_purchase_only } = req.body;
    const result = await db.query(
      `INSERT INTO promo_codes (code, type, value, max_uses, valid_from, valid_until, first_purchase_only)
       VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *`,
      [code.toUpperCase(), type, value, max_uses, valid_from || new Date(), valid_until, first_purchase_only || false]
    );
    res.status(201).json({ promo: result.rows[0] });
  } catch (err) {
    next(err);
  }
});

// PUT /promos/:id - Update promo code (admin)
router.put('/:id', authenticate, requireRole('admin'), async (req, res, next) => {
  try {
    const { is_active, max_uses, valid_until } = req.body;
    const updates = [];
    const values = [];
    let idx = 1;

    if (is_active !== undefined) { updates.push(`is_active = $${idx}`); values.push(is_active); idx++; }
    if (max_uses !== undefined) { updates.push(`max_uses = $${idx}`); values.push(max_uses); idx++; }
    if (valid_until !== undefined) { updates.push(`valid_until = $${idx}`); values.push(valid_until); idx++; }

    if (updates.length === 0) return res.status(400).json({ error: 'No fields to update' });

    values.push(req.params.id);
    const result = await db.query(
      `UPDATE promo_codes SET ${updates.join(', ')} WHERE id = $${idx} RETURNING *`,
      values
    );
    res.json({ promo: result.rows[0] });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
