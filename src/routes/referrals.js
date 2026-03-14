const express = require('express');
const db = require('../config/database');
const { authenticate } = require('../middleware/auth');
const creditEngine = require('../services/credit-engine');

const router = express.Router();

// GET /referrals - Get referral stats
router.get('/', authenticate, async (req, res, next) => {
  try {
    const user = await db.query('SELECT referral_code FROM users WHERE id = $1', [req.user.id]);

    const stats = await db.query(
      `SELECT
         COUNT(*) as total_referrals,
         COUNT(*) FILTER (WHERE status = 'credited') as credited,
         COUNT(*) FILTER (WHERE status = 'pending') as pending,
         COALESCE(SUM(reward_credits) FILTER (WHERE status = 'credited'), 0) as total_credits_earned
       FROM referral_rewards WHERE referrer_id = $1`,
      [req.user.id]
    );

    const referrals = await db.query(
      `SELECT rr.status, rr.reward_credits, rr.created_at,
              u.first_name, u.last_name
       FROM referral_rewards rr
       JOIN users u ON rr.referred_id = u.id
       WHERE rr.referrer_id = $1
       ORDER BY rr.created_at DESC`,
      [req.user.id]
    );

    res.json({
      referral_code: user.rows[0].referral_code,
      stats: stats.rows[0],
      referrals: referrals.rows,
    });
  } catch (err) {
    next(err);
  }
});

// POST /referrals/credit - Credit pending referral (called after referred user's first booking)
router.post('/credit/:referralId', authenticate, async (req, res, next) => {
  try {
    // This would typically be called internally, not by users
    if (req.user.role !== 'admin') {
      return res.status(403).json({ error: 'Admin only' });
    }

    const reward = await db.query(
      "SELECT * FROM referral_rewards WHERE id = $1 AND status = 'pending'",
      [req.params.referralId]
    );
    if (reward.rows.length === 0) {
      return res.status(404).json({ error: 'Referral reward not found or already credited' });
    }

    const r = reward.rows[0];

    // Credit referrer
    await creditEngine.addReferralBonus(r.referrer_id, r.reward_credits, r.id);
    // Credit referred user too
    await creditEngine.addReferralBonus(r.referred_id, r.reward_credits, r.id);

    await db.query("UPDATE referral_rewards SET status = 'credited' WHERE id = $1", [r.id]);

    res.json({ message: 'Referral reward credited to both users' });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
