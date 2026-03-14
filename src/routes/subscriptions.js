const express = require('express');
const db = require('../config/database');
const { authenticate } = require('../middleware/auth');
const creditEngine = require('../services/credit-engine');

const router = express.Router();

// GET /subscriptions/plans - List available plans
router.get('/plans', async (req, res, next) => {
  try {
    const result = await db.query(
      'SELECT id, name, slug, price_cents, currency, credits, max_rollover, description, features, sort_order FROM plans WHERE is_active = true ORDER BY sort_order ASC'
    );
    res.json({ plans: result.rows });
  } catch (err) {
    next(err);
  }
});

// GET /subscriptions/current - User's current subscription
router.get('/current', authenticate, async (req, res, next) => {
  try {
    const result = await db.query(
      `SELECT s.*, p.name as plan_name, p.slug as plan_slug, p.price_cents,
              p.currency, p.credits as plan_credits, p.max_rollover
       FROM subscriptions s
       JOIN plans p ON s.plan_id = p.id
       WHERE s.user_id = $1 AND s.status IN ('active', 'paused', 'trialing')
       ORDER BY s.created_at DESC LIMIT 1`,
      [req.user.id]
    );

    if (result.rows.length === 0) {
      return res.json({ subscription: null });
    }

    const subscription = result.rows[0];
    const balance = await creditEngine.getBalance(req.user.id);

    res.json({ subscription: { ...subscription, credit_balance: balance } });
  } catch (err) {
    next(err);
  }
});

// POST /subscriptions - Create a subscription (simplified for dev, Stripe integration later)
router.post('/', authenticate, async (req, res, next) => {
  try {
    const { plan_slug } = req.body;
    if (!plan_slug) {
      return res.status(400).json({ error: 'plan_slug is required' });
    }

    // Check for existing active subscription
    const existing = await db.query(
      "SELECT id FROM subscriptions WHERE user_id = $1 AND status IN ('active', 'paused', 'trialing')",
      [req.user.id]
    );
    if (existing.rows.length > 0) {
      return res.status(409).json({ error: 'Already have an active subscription. Use upgrade/downgrade instead.' });
    }

    const plan = await db.query('SELECT * FROM plans WHERE slug = $1 AND is_active = true', [plan_slug]);
    if (plan.rows.length === 0) {
      return res.status(404).json({ error: 'Plan not found' });
    }

    const p = plan.rows[0];
    const now = new Date();
    const periodEnd = new Date(now);
    periodEnd.setMonth(periodEnd.getMonth() + 1);

    // Create subscription (in production, this would go through Stripe first)
    const result = await db.query(
      `INSERT INTO subscriptions (user_id, plan_id, status, current_period_start, current_period_end)
       VALUES ($1, $2, 'active', $3, $4) RETURNING *`,
      [req.user.id, p.id, now, periodEnd]
    );

    // Allocate initial credits
    await creditEngine.allocateCredits(req.user.id, result.rows[0].id, p.credits);
    const balance = await creditEngine.getBalance(req.user.id);

    res.status(201).json({
      subscription: { ...result.rows[0], plan_name: p.name, credit_balance: balance },
      message: `Subscribed to ${p.name}. ${p.credits} credits allocated.`,
    });
  } catch (err) {
    next(err);
  }
});

// PUT /subscriptions/upgrade - Upgrade/downgrade plan
router.put('/change-plan', authenticate, async (req, res, next) => {
  try {
    const { plan_slug } = req.body;
    if (!plan_slug) {
      return res.status(400).json({ error: 'plan_slug is required' });
    }

    const sub = await db.query(
      "SELECT s.*, p.slug as current_slug FROM subscriptions s JOIN plans p ON s.plan_id = p.id WHERE s.user_id = $1 AND s.status = 'active' LIMIT 1",
      [req.user.id]
    );
    if (sub.rows.length === 0) {
      return res.status(404).json({ error: 'No active subscription found' });
    }

    if (sub.rows[0].current_slug === plan_slug) {
      return res.status(400).json({ error: 'Already on this plan' });
    }

    const newPlan = await db.query('SELECT * FROM plans WHERE slug = $1 AND is_active = true', [plan_slug]);
    if (newPlan.rows.length === 0) {
      return res.status(404).json({ error: 'Plan not found' });
    }

    // Update subscription to new plan (effective next billing cycle in production)
    await db.query(
      'UPDATE subscriptions SET plan_id = $1 WHERE id = $2',
      [newPlan.rows[0].id, sub.rows[0].id]
    );

    res.json({
      message: `Plan changed to ${newPlan.rows[0].name}. New credit allocation will apply at next billing cycle.`,
      new_plan: newPlan.rows[0].name,
    });
  } catch (err) {
    next(err);
  }
});

// POST /subscriptions/cancel - Cancel subscription
router.post('/cancel', authenticate, async (req, res, next) => {
  try {
    const sub = await db.query(
      "SELECT * FROM subscriptions WHERE user_id = $1 AND status = 'active' LIMIT 1",
      [req.user.id]
    );
    if (sub.rows.length === 0) {
      return res.status(404).json({ error: 'No active subscription found' });
    }

    // Cancel at period end
    await db.query(
      "UPDATE subscriptions SET status = 'cancelled', cancelled_at = NOW() WHERE id = $1",
      [sub.rows[0].id]
    );

    // Expire all credits
    const expired = await creditEngine.expireAllCredits(req.user.id, sub.rows[0].id);

    res.json({
      message: 'Subscription cancelled. All credits have been expired.',
      credits_expired: expired,
    });
  } catch (err) {
    next(err);
  }
});

// POST /subscriptions/pause - Pause subscription
router.post('/pause', authenticate, async (req, res, next) => {
  try {
    const sub = await db.query(
      "SELECT * FROM subscriptions WHERE user_id = $1 AND status = 'active' LIMIT 1",
      [req.user.id]
    );
    if (sub.rows.length === 0) {
      return res.status(404).json({ error: 'No active subscription found' });
    }

    const pauseEnd = new Date();
    pauseEnd.setMonth(pauseEnd.getMonth() + 1);

    await db.query(
      "UPDATE subscriptions SET status = 'paused', pause_start = NOW(), pause_end = $1 WHERE id = $2",
      [pauseEnd, sub.rows[0].id]
    );

    res.json({ message: 'Subscription paused for 1 month.' });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
