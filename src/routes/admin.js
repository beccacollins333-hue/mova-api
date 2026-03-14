const express = require('express');
const db = require('../config/database');
const { authenticate, requireRole } = require('../middleware/auth');
const creditEngine = require('../services/credit-engine');

const router = express.Router();

// All routes require admin role
router.use(authenticate, requireRole('admin'));

// GET /admin/dashboard - Overview stats
router.get('/dashboard', async (req, res, next) => {
  try {
    const [users, activeSubscriptions, bookingsToday, revenue, studios] = await Promise.all([
      db.query('SELECT COUNT(*) as count FROM users WHERE role = $1', ['user']),
      db.query("SELECT COUNT(*) as count FROM subscriptions WHERE status = 'active'"),
      db.query("SELECT COUNT(*) as count FROM bookings WHERE created_at::date = CURRENT_DATE"),
      db.query("SELECT COALESCE(SUM(p.price_cents), 0) as total FROM subscriptions s JOIN plans p ON s.plan_id = p.id WHERE s.status = 'active'"),
      db.query('SELECT COUNT(*) as count FROM studios WHERE is_active = true'),
    ]);

    res.json({
      total_users: parseInt(users.rows[0].count),
      active_subscriptions: parseInt(activeSubscriptions.rows[0].count),
      bookings_today: parseInt(bookingsToday.rows[0].count),
      monthly_recurring_revenue_cents: parseInt(revenue.rows[0].total),
      active_studios: parseInt(studios.rows[0].count),
    });
  } catch (err) {
    next(err);
  }
});

// GET /admin/users - List users
router.get('/users', async (req, res, next) => {
  try {
    const { search, role, limit = 50, offset = 0 } = req.query;
    let query = `
      SELECT u.id, u.email, u.first_name, u.last_name, u.role, u.is_active, u.created_at,
             s.status as subscription_status, p.name as plan_name
      FROM users u
      LEFT JOIN subscriptions s ON s.user_id = u.id AND s.status = 'active'
      LEFT JOIN plans p ON s.plan_id = p.id
      WHERE 1=1
    `;
    const params = [];
    let idx = 1;

    if (search) {
      query += ` AND (u.email ILIKE $${idx} OR u.first_name ILIKE $${idx} OR u.last_name ILIKE $${idx})`;
      params.push(`%${search}%`);
      idx++;
    }
    if (role) {
      query += ` AND u.role = $${idx}`;
      params.push(role);
      idx++;
    }

    query += ` ORDER BY u.created_at DESC LIMIT $${idx} OFFSET $${idx + 1}`;
    params.push(parseInt(limit), parseInt(offset));

    const result = await db.query(query, params);
    res.json({ users: result.rows });
  } catch (err) {
    next(err);
  }
});

// GET /admin/users/growth - Cumulative user growth
router.get('/users/growth', async (req, res, next) => {
  try {
    const result = await db.query(`
      SELECT DATE_TRUNC('week', created_at)::date::text as week,
             COUNT(*) as new_users,
             SUM(COUNT(*)) OVER (ORDER BY DATE_TRUNC('week', created_at)) as cumulative
      FROM users
      GROUP BY DATE_TRUNC('week', created_at)
      ORDER BY week ASC
    `);
    res.json({ growth: result.rows });
  } catch (err) {
    next(err);
  }
});

// GET /admin/users/:id - User detail
router.get('/users/:id', async (req, res, next) => {
  try {
    const [user, subscription, credits, bookings] = await Promise.all([
      db.query('SELECT id, email, phone, first_name, last_name, role, is_active, referral_code, preferences, created_at FROM users WHERE id = $1', [req.params.id]),
      db.query("SELECT s.*, p.name as plan_name, p.credits as plan_credits FROM subscriptions s JOIN plans p ON s.plan_id = p.id WHERE s.user_id = $1 AND s.status IN ('active','paused') LIMIT 1", [req.params.id]),
      creditEngine.getBalance(req.params.id),
      db.query('SELECT COUNT(*) as total FROM bookings WHERE user_id = $1', [req.params.id]),
    ]);

    if (user.rows.length === 0) return res.status(404).json({ error: 'User not found' });

    res.json({
      user: user.rows[0],
      subscription: subscription.rows[0] || null,
      credit_balance: credits,
      total_bookings: parseInt(bookings.rows[0].total),
    });
  } catch (err) {
    next(err);
  }
});

// PUT /admin/users/:id - Update user (activate/deactivate, change role)
router.put('/users/:id', async (req, res, next) => {
  try {
    const { is_active, role } = req.body;
    const updates = [];
    const values = [];
    let idx = 1;

    if (is_active !== undefined) { updates.push(`is_active = $${idx}`); values.push(is_active); idx++; }
    if (role) { updates.push(`role = $${idx}`); values.push(role); idx++; }

    if (updates.length === 0) return res.status(400).json({ error: 'No fields to update' });

    values.push(req.params.id);
    const result = await db.query(
      `UPDATE users SET ${updates.join(', ')} WHERE id = $${idx} RETURNING id, email, first_name, last_name, role, is_active`,
      values
    );
    res.json({ user: result.rows[0] });
  } catch (err) {
    next(err);
  }
});

// POST /admin/users/:id/adjust-credits - Manual credit adjustment
router.post('/users/:id/adjust-credits', async (req, res, next) => {
  try {
    const { amount, reason } = req.body;
    if (!amount || !reason) return res.status(400).json({ error: 'Amount and reason required' });

    const client = await db.getClient();
    try {
      await client.query('BEGIN');
      await creditEngine.addEntry(
        client, req.params.id, 'manual_adjustment', parseInt(amount),
        `Admin adjustment: ${reason}`
      );
      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }

    const balance = await creditEngine.getBalance(req.params.id);
    res.json({ message: 'Credits adjusted', new_balance: balance });
  } catch (err) {
    next(err);
  }
});

// GET /admin/studios - List all studios
router.get('/studios', async (req, res, next) => {
  try {
    const result = await db.query(
      `SELECT s.*, u.email as owner_email, u.first_name as owner_first_name
       FROM studios s
       LEFT JOIN users u ON s.owner_id = u.id
       ORDER BY s.created_at DESC`
    );
    res.json({ studios: result.rows });
  } catch (err) {
    next(err);
  }
});

// GET /admin/bookings - All bookings
router.get('/bookings', async (req, res, next) => {
  try {
    const { date, studio_id, status, limit = 50, offset = 0 } = req.query;

    let query = `
      SELECT b.*, ci.date, ci.start_time, ci.end_time,
             c.name as class_name, s.name as studio_name,
             u.first_name, u.last_name, u.email
      FROM bookings b
      JOIN class_instances ci ON b.class_instance_id = ci.id
      JOIN classes c ON ci.class_id = c.id
      JOIN studios s ON ci.studio_id = s.id
      JOIN users u ON b.user_id = u.id
      WHERE 1=1
    `;
    const params = [];
    let idx = 1;

    if (date) { query += ` AND ci.date = $${idx}`; params.push(date); idx++; }
    if (studio_id) { query += ` AND b.studio_id = $${idx}`; params.push(studio_id); idx++; }
    if (status) { query += ` AND b.status = $${idx}`; params.push(status); idx++; }
    if (req.query.user_id) { query += ` AND b.user_id = $${idx}`; params.push(req.query.user_id); idx++; }

    query += ` ORDER BY b.created_at DESC LIMIT $${idx} OFFSET $${idx + 1}`;
    params.push(parseInt(limit), parseInt(offset));

    const result = await db.query(query, params);
    res.json({ bookings: result.rows });
  } catch (err) {
    next(err);
  }
});

// GET /admin/revenue - Revenue report
router.get('/revenue', async (req, res, next) => {
  try {
    const monthly = await db.query(`
      SELECT DATE_TRUNC('month', s.created_at) as month,
             COUNT(*) as subscriptions,
             SUM(p.price_cents) as revenue_cents
      FROM subscriptions s
      JOIN plans p ON s.plan_id = p.id
      GROUP BY DATE_TRUNC('month', s.created_at)
      ORDER BY month DESC
      LIMIT 12
    `);

    const byPlan = await db.query(`
      SELECT p.name, p.slug, COUNT(*) as active_count, p.price_cents
      FROM subscriptions s
      JOIN plans p ON s.plan_id = p.id
      WHERE s.status = 'active'
      GROUP BY p.name, p.slug, p.price_cents
      ORDER BY p.price_cents ASC
    `);

    res.json({
      monthly_revenue: monthly.rows,
      revenue_by_plan: byPlan.rows,
    });
  } catch (err) {
    next(err);
  }
});

// GET /admin/studios/top - Top studios by bookings
router.get('/studios/top', async (req, res, next) => {
  try {
    const result = await db.query(`
      SELECT s.name, s.id, COUNT(b.id) as total_bookings,
             COUNT(b.id) FILTER (WHERE b.status = 'completed') as completed,
             COUNT(b.id) FILTER (WHERE b.status = 'no_show') as no_shows,
             COALESCE(SUM(b.credits_charged), 0) as total_credits
      FROM studios s
      LEFT JOIN bookings b ON b.studio_id = s.id
      WHERE s.is_active = true
      GROUP BY s.id, s.name
      ORDER BY total_bookings DESC
      LIMIT 10
    `);
    res.json({ studios: result.rows });
  } catch (err) {
    next(err);
  }
});

// PUT /admin/studios/:id - Admin update studio (supports is_active toggle)
router.put('/studios/:id', async (req, res, next) => {
  try {
    const { is_active, is_featured } = req.body;
    const updates = [];
    const values = [];
    let idx = 1;

    if (is_active !== undefined) { updates.push(`is_active = $${idx}`); values.push(is_active); idx++; }
    if (is_featured !== undefined) { updates.push(`is_featured = $${idx}`); values.push(is_featured); idx++; }

    if (updates.length === 0) return res.status(400).json({ error: 'No fields to update' });

    values.push(req.params.id);
    const result = await db.query(
      `UPDATE studios SET ${updates.join(', ')}, updated_at = NOW() WHERE id = $${idx} RETURNING id, name, is_active, is_featured`,
      values
    );
    if (result.rows.length === 0) return res.status(404).json({ error: 'Studio not found' });
    res.json({ studio: result.rows[0] });
  } catch (err) {
    next(err);
  }
});

// GET /admin/users/:id/credits - Credit ledger for a user
router.get('/users/:id/credits', async (req, res, next) => {
  try {
    const { limit = 20, offset = 0 } = req.query;
    const history = await creditEngine.getHistory(req.params.id, parseInt(limit), parseInt(offset));
    const balance = await creditEngine.getBalance(req.params.id);
    res.json({ balance, history });
  } catch (err) {
    next(err);
  }
});

// GET /admin/users/:id/referrals - Referral stats for a user
router.get('/users/:id/referrals', async (req, res, next) => {
  try {
    const user = await db.query('SELECT referral_code FROM users WHERE id = $1', [req.params.id]);
    if (user.rows.length === 0) return res.status(404).json({ error: 'User not found' });

    const stats = await db.query(
      `SELECT
         COUNT(*) as total_referrals,
         COUNT(*) FILTER (WHERE status = 'credited') as credited,
         COUNT(*) FILTER (WHERE status = 'pending') as pending,
         COALESCE(SUM(reward_credits) FILTER (WHERE status = 'credited'), 0) as total_credits_earned
       FROM referral_rewards WHERE referrer_id = $1`,
      [req.params.id]
    );

    res.json({
      referral_code: user.rows[0].referral_code,
      stats: stats.rows[0],
    });
  } catch (err) {
    next(err);
  }
});

// GET /admin/bookings/stats - Booking stats
router.get('/bookings/stats', async (req, res, next) => {
  try {
    const result = await db.query(`
      SELECT
        COUNT(*) as total,
        COUNT(*) FILTER (WHERE status = 'confirmed') as confirmed,
        COUNT(*) FILTER (WHERE status = 'completed') as completed,
        COUNT(*) FILTER (WHERE status = 'cancelled') as cancelled,
        COUNT(*) FILTER (WHERE status = 'no_show') as no_shows
      FROM bookings
    `);
    res.json(result.rows[0]);
  } catch (err) {
    next(err);
  }
});

// POST /admin/bookings/:id/cancel - Admin cancel booking with refund
router.post('/bookings/:id/cancel', async (req, res, next) => {
  try {
    const client = await db.getClient();
    try {
      await client.query('BEGIN');
      const booking = await client.query(
        "SELECT b.*, ci.date, ci.start_time FROM bookings b JOIN class_instances ci ON b.class_instance_id = ci.id WHERE b.id = $1 FOR UPDATE",
        [req.params.id]
      );
      if (booking.rows.length === 0) { await client.query('ROLLBACK'); return res.status(404).json({ error: 'Booking not found' }); }
      const b = booking.rows[0];
      if (b.status !== 'confirmed') { await client.query('ROLLBACK'); return res.status(400).json({ error: `Cannot cancel a ${b.status} booking` }); }

      // Full refund for admin cancel (no late fee)
      await client.query(
        "UPDATE bookings SET status = 'cancelled', cancelled_at = NOW() WHERE id = $1",
        [req.params.id]
      );
      await client.query(
        "UPDATE class_instances SET spots_booked = GREATEST(spots_booked - 1, 0) WHERE id = $1",
        [b.class_instance_id]
      );
      await creditEngine.addEntry(client, b.user_id, 'refund', b.credits_charged, 'Admin cancelled booking — full refund');
      await client.query('COMMIT');
      res.json({ message: 'Booking cancelled and credits refunded', credits_refunded: b.credits_charged });
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  } catch (err) {
    next(err);
  }
});

// POST /admin/bookings/:id/no-show - Admin mark as no-show with penalty
router.post('/bookings/:id/no-show', async (req, res, next) => {
  try {
    const client = await db.getClient();
    try {
      await client.query('BEGIN');
      const booking = await client.query(
        "SELECT * FROM bookings WHERE id = $1 FOR UPDATE",
        [req.params.id]
      );
      if (booking.rows.length === 0) { await client.query('ROLLBACK'); return res.status(404).json({ error: 'Booking not found' }); }
      const b = booking.rows[0];
      if (b.status !== 'confirmed') { await client.query('ROLLBACK'); return res.status(400).json({ error: `Cannot mark a ${b.status} booking as no-show` }); }

      await client.query("UPDATE bookings SET status = 'no_show' WHERE id = $1", [req.params.id]);
      // 25% penalty capped at balance
      const penalty = Math.ceil(b.credits_charged * 0.25);
      const balance = await creditEngine.getBalance(b.user_id);
      const actualPenalty = Math.min(penalty, balance);
      if (actualPenalty > 0) {
        await creditEngine.addEntry(client, b.user_id, 'no_show_fee', -actualPenalty, 'No-show penalty (admin)');
      }
      await client.query('COMMIT');
      res.json({ message: 'Marked as no-show', penalty: actualPenalty });
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  } catch (err) {
    next(err);
  }
});

// POST /admin/bookings/:id/check-in - Admin force check-in (no QR required)
router.post('/bookings/:id/check-in', async (req, res, next) => {
  try {
    const result = await db.query(
      "UPDATE bookings SET status = 'completed', checked_in_at = NOW() WHERE id = $1 AND status = 'confirmed' RETURNING *",
      [req.params.id]
    );
    if (result.rows.length === 0) return res.status(400).json({ error: 'Booking not found or not in confirmed status' });
    res.json({ message: 'Checked in', booking: result.rows[0] });
  } catch (err) {
    next(err);
  }
});

// GET /admin/bookings/daily - Daily booking counts (last 30 days)
router.get('/bookings/daily', async (req, res, next) => {
  try {
    const result = await db.query(`
      SELECT ci.date::text as date, COUNT(*) as count
      FROM bookings b
      JOIN class_instances ci ON b.class_instance_id = ci.id
      WHERE ci.date >= CURRENT_DATE - INTERVAL '30 days'
      GROUP BY ci.date
      ORDER BY ci.date ASC
    `);
    res.json({ daily: result.rows });
  } catch (err) {
    next(err);
  }
});


// GET /admin/categories - Booking count by class category
router.get('/categories', async (req, res, next) => {
  try {
    const result = await db.query(`
      SELECT c.category, COUNT(*) as count
      FROM bookings b
      JOIN class_instances ci ON b.class_instance_id = ci.id
      JOIN classes c ON ci.class_id = c.id
      GROUP BY c.category
      ORDER BY count DESC
    `);
    res.json({ categories: result.rows });
  } catch (err) {
    next(err);
  }
});


// POST /admin/generate-instances - Manually generate class instances
router.post('/generate-instances', async (req, res, next) => {
  try {
    const { days_ahead = 14 } = req.body;
    const scheduleRows = await db.query(`
      SELECT s.*, c.name as class_name, c.studio_id, c.max_capacity, c.credit_cost as class_credit_cost,
             st.credit_cost as studio_credit_cost
      FROM schedules s
      JOIN classes c ON s.class_id = c.id
      JOIN studios st ON c.studio_id = st.id
      WHERE c.is_active = true AND s.is_recurring = true AND s.is_cancelled = false
      AND st.is_active = true
    `);

    let created = 0;
    for (const schedule of scheduleRows.rows) {
      for (let d = 0; d < days_ahead; d++) {
        const date = new Date();
        date.setDate(date.getDate() + d);
        // day_of_week: 0=Sunday, 6=Saturday (matches JS getDay())
        if (date.getDay() !== schedule.day_of_week) continue;

        const dateStr = date.toISOString().split('T')[0];
        const capacity = schedule.override_capacity || schedule.max_capacity;
        const creditCost = schedule.override_credit_cost || schedule.class_credit_cost || schedule.studio_credit_cost;

        try {
          await db.query(
            `INSERT INTO class_instances (schedule_id, class_id, studio_id, date, start_time, end_time, capacity, credit_cost, status, is_peak, base_credit_cost, peak_multiplier)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'scheduled', false, $8, 1.0)
             ON CONFLICT (schedule_id, date) DO NOTHING`,
            [schedule.id, schedule.class_id, schedule.studio_id, dateStr, schedule.start_time, schedule.end_time, capacity, creditCost]
          );
          created++;
        } catch (err) {
          // Skip duplicates
        }
      }
    }
    res.json({ message: `Generated ${created} class instances for ${days_ahead} days ahead` });
  } catch (err) {
    next(err);
  }
});

// GET /admin/health - Database health check
router.get('/health', async (req, res, next) => {
  try {
    const start = Date.now();
    await db.query('SELECT 1');
    const dbLatency = Date.now() - start;

    const tables = await db.query(`
      SELECT relname as table_name, n_live_tup as row_count
      FROM pg_stat_user_tables
      ORDER BY n_live_tup DESC
      LIMIT 20
    `);

    const dbSize = await db.query(`SELECT pg_size_pretty(pg_database_size(current_database())) as size`);

    res.json({
      status: 'healthy',
      db_latency_ms: dbLatency,
      db_size: dbSize.rows[0].size,
      tables: tables.rows,
    });
  } catch (err) {
    res.json({ status: 'unhealthy', error: err instanceof Error ? err.message : 'Unknown error' });
  }
});

// PUT /admin/plans/:id - Edit plan
router.put('/plans/:id', async (req, res, next) => {
  try {
    const { name, price_cents, credits, max_rollover, is_active } = req.body;
    const updates = [];
    const values = [];
    let idx = 1;

    if (name !== undefined) { updates.push(`name = $${idx}`); values.push(name); idx++; }
    if (price_cents !== undefined) { updates.push(`price_cents = $${idx}`); values.push(parseInt(price_cents)); idx++; }
    if (credits !== undefined) { updates.push(`credits = $${idx}`); values.push(parseInt(credits)); idx++; }
    if (max_rollover !== undefined) { updates.push(`max_rollover = $${idx}`); values.push(parseInt(max_rollover)); idx++; }
    if (is_active !== undefined) { updates.push(`is_active = $${idx}`); values.push(is_active); idx++; }

    if (updates.length === 0) return res.status(400).json({ error: 'No fields to update' });

    values.push(req.params.id);
    const result = await db.query(
      `UPDATE plans SET ${updates.join(', ')} WHERE id = $${idx} RETURNING *`,
      values
    );
    if (result.rows.length === 0) return res.status(404).json({ error: 'Plan not found' });
    res.json({ plan: result.rows[0] });
  } catch (err) {
    next(err);
  }
});

// GET /admin/subscriptions - List active subscriptions
router.get('/subscriptions', async (req, res, next) => {
  try {
    const { status = 'active', limit = 50, offset = 0 } = req.query;
    const result = await db.query(
      `SELECT s.*, p.name as plan_name, p.slug as plan_slug, p.price_cents,
              u.email, u.first_name, u.last_name
       FROM subscriptions s
       JOIN plans p ON s.plan_id = p.id
       JOIN users u ON s.user_id = u.id
       WHERE s.status = $1
       ORDER BY s.created_at DESC
       LIMIT $2 OFFSET $3`,
      [status, parseInt(limit), parseInt(offset)]
    );
    const countResult = await db.query(
      'SELECT COUNT(*) as total FROM subscriptions WHERE status = $1',
      [status]
    );
    res.json({ subscriptions: result.rows, total: parseInt(countResult.rows[0].total) });
  } catch (err) {
    next(err);
  }
});

// POST /admin/subscriptions/:id/cancel - Admin cancel subscription
router.post('/subscriptions/:id/cancel', async (req, res, next) => {
  try {
    const sub = await db.query("SELECT * FROM subscriptions WHERE id = $1 AND status = 'active'", [req.params.id]);
    if (sub.rows.length === 0) return res.status(404).json({ error: 'Active subscription not found' });

    await db.query("UPDATE subscriptions SET status = 'cancelled', cancelled_at = NOW() WHERE id = $1", [req.params.id]);
    await creditEngine.expireAllCredits(sub.rows[0].user_id, req.params.id);
    res.json({ message: 'Subscription cancelled' });
  } catch (err) {
    next(err);
  }
});

// PUT /admin/subscriptions/:id/change-plan - Admin change subscription plan
router.put('/subscriptions/:id/change-plan', async (req, res, next) => {
  try {
    const { plan_id } = req.body;
    if (!plan_id) return res.status(400).json({ error: 'plan_id required' });

    const sub = await db.query("SELECT * FROM subscriptions WHERE id = $1 AND status = 'active'", [req.params.id]);
    if (sub.rows.length === 0) return res.status(404).json({ error: 'Active subscription not found' });

    const plan = await db.query('SELECT * FROM plans WHERE id = $1 AND is_active = true', [plan_id]);
    if (plan.rows.length === 0) return res.status(404).json({ error: 'Plan not found' });

    await db.query('UPDATE subscriptions SET plan_id = $1 WHERE id = $2', [plan_id, req.params.id]);
    res.json({ message: `Plan changed to ${plan.rows[0].name}` });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
