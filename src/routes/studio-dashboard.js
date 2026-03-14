const express = require('express');
const db = require('../config/database');
const { authenticate, requireRole } = require('../middleware/auth');

const router = express.Router();

// All routes require studio_owner or admin role
router.use(authenticate, requireRole('studio_owner', 'admin'));

// GET /studio-dashboard/my-studio - Get owner's studio
router.get('/my-studio', async (req, res, next) => {
  try {
    const result = await db.query(
      'SELECT * FROM studios WHERE owner_id = $1 AND is_active = true LIMIT 1',
      [req.user.id]
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'No studio found for this account' });
    }
    res.json({ studio: result.rows[0] });
  } catch (err) {
    next(err);
  }
});

// GET /studio-dashboard/today - Today's bookings summary
router.get('/today', async (req, res, next) => {
  try {
    const studio = await db.query('SELECT id FROM studios WHERE owner_id = $1 LIMIT 1', [req.user.id]);
    if (studio.rows.length === 0) return res.status(404).json({ error: 'No studio found' });
    const studioId = studio.rows[0].id;

    const today = new Date().toISOString().split('T')[0];

    const bookings = await db.query(
      `SELECT b.id, b.status, b.checked_in_at, b.qr_code,
              ci.start_time, ci.end_time, ci.capacity, ci.spots_booked,
              c.name as class_name, c.instructor_name,
              u.first_name, u.last_name, u.email
       FROM bookings b
       JOIN class_instances ci ON b.class_instance_id = ci.id
       JOIN classes c ON ci.class_id = c.id
       JOIN users u ON b.user_id = u.id
       WHERE b.studio_id = $1 AND ci.date = $2
       ORDER BY ci.start_time ASC, u.last_name ASC`,
      [studioId, today]
    );

    const stats = await db.query(
      `SELECT
         COUNT(*) as total_bookings,
         COUNT(*) FILTER (WHERE b.status = 'confirmed') as confirmed,
         COUNT(*) FILTER (WHERE b.checked_in_at IS NOT NULL) as checked_in,
         COUNT(*) FILTER (WHERE b.status = 'cancelled') as cancelled
       FROM bookings b
       JOIN class_instances ci ON b.class_instance_id = ci.id
       WHERE b.studio_id = $1 AND ci.date = $2`,
      [studioId, today]
    );

    res.json({
      date: today,
      bookings: bookings.rows,
      stats: stats.rows[0],
    });
  } catch (err) {
    next(err);
  }
});

// GET /studio-dashboard/bookings - All bookings for the studio
router.get('/bookings', async (req, res, next) => {
  try {
    const studio = await db.query('SELECT id FROM studios WHERE owner_id = $1 LIMIT 1', [req.user.id]);
    if (studio.rows.length === 0) return res.status(404).json({ error: 'No studio found' });

    const { from_date, to_date, status, limit = 50, offset = 0 } = req.query;

    let query = `
      SELECT b.id, b.status, b.checked_in_at, b.cancelled_at, b.cancellation_reason, b.credits_charged, b.created_at,
             ci.date, ci.start_time, ci.end_time,
             c.name as class_name, c.instructor_name,
             u.first_name, u.last_name, u.email
      FROM bookings b
      JOIN class_instances ci ON b.class_instance_id = ci.id
      JOIN classes c ON ci.class_id = c.id
      JOIN users u ON b.user_id = u.id
      WHERE b.studio_id = $1
    `;
    const params = [studio.rows[0].id];
    let idx = 2;

    if (from_date) { query += ` AND ci.date >= $${idx}`; params.push(from_date); idx++; }
    if (to_date) { query += ` AND ci.date <= $${idx}`; params.push(to_date); idx++; }
    if (status) { query += ` AND b.status = $${idx}`; params.push(status); idx++; }
    if (req.query.class_name) { query += ` AND c.name = $${idx}`; params.push(req.query.class_name); idx++; }

    query += ` ORDER BY ci.date DESC, ci.start_time DESC LIMIT $${idx} OFFSET $${idx + 1}`;
    params.push(parseInt(limit), parseInt(offset));

    const result = await db.query(query, params);
    res.json({ bookings: result.rows });
  } catch (err) {
    next(err);
  }
});

// POST /studio-dashboard/bookings/:id/cancel - Studio-side cancel a booking
router.post('/bookings/:id/cancel', async (req, res, next) => {
  try {
    const studio = await db.query('SELECT id FROM studios WHERE owner_id = $1 LIMIT 1', [req.user.id]);
    if (studio.rows.length === 0) return res.status(404).json({ error: 'No studio found' });

    const booking = await db.query(
      `SELECT b.*, ci.credit_cost, c.name as class_name
       FROM bookings b
       JOIN class_instances ci ON b.class_instance_id = ci.id
       JOIN classes c ON ci.class_id = c.id
       WHERE b.id = $1 AND b.studio_id = $2 AND b.status = 'confirmed'`,
      [req.params.id, studio.rows[0].id]
    );

    if (booking.rows.length === 0) {
      return res.status(404).json({ error: 'Booking not found or already cancelled' });
    }

    const b = booking.rows[0];
    const reason = req.body.reason || 'Cancelled by studio';

    // Cancel the booking
    await db.query(
      `UPDATE bookings SET status = 'cancelled', cancelled_at = NOW(), cancellation_reason = $2 WHERE id = $1`,
      [b.id, reason]
    );

    // Decrement spots_booked
    await db.query(
      'UPDATE class_instances SET spots_booked = GREATEST(spots_booked - 1, 0) WHERE id = $1',
      [b.class_instance_id]
    );

    // Full refund (studio-initiated cancellations are always full refund)
    const creditEngine = require('../services/credit-engine');
    const client = await db.getClient();
    try {
      await client.query('BEGIN');
      await creditEngine.addEntry(
        client, b.user_id, 'refund', b.credits_charged,
        `Studio cancellation refund: ${b.class_name} - ${reason}`,
        null, b.id
      );
      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }

    res.json({ message: 'Booking cancelled', booking_id: b.id });
  } catch (err) {
    next(err);
  }
});

// GET /studio-dashboard/revenue - Revenue summary
router.get('/revenue', async (req, res, next) => {
  try {
    const studio = await db.query('SELECT id FROM studios WHERE owner_id = $1 LIMIT 1', [req.user.id]);
    if (studio.rows.length === 0) return res.status(404).json({ error: 'No studio found' });
    const studioId = studio.rows[0].id;

    const monthly = await db.query(
      `SELECT DATE_TRUNC('month', ci.date) as month,
              COUNT(*) FILTER (WHERE b.status IN ('completed', 'confirmed')) as total_bookings,
              COUNT(*) FILTER (WHERE b.status = 'completed') as completed_bookings,
              SUM(b.credits_charged) FILTER (WHERE b.status IN ('completed', 'confirmed')) as total_credits
       FROM bookings b
       JOIN class_instances ci ON b.class_instance_id = ci.id
       WHERE b.studio_id = $1
       GROUP BY DATE_TRUNC('month', ci.date)
       ORDER BY month DESC LIMIT 12`,
      [studioId]
    );

    const payouts = await db.query(
      'SELECT * FROM studio_payouts WHERE studio_id = $1 ORDER BY period_end DESC LIMIT 12',
      [studioId]
    );

    res.json({ monthly: monthly.rows, payouts: payouts.rows });
  } catch (err) {
    next(err);
  }
});

// GET /studio-dashboard/revenue-stats - Enhanced revenue analytics
router.get('/revenue-stats', async (req, res, next) => {
  try {
    const studio = await db.query('SELECT id FROM studios WHERE owner_id = $1 LIMIT 1', [req.user.id]);
    if (studio.rows.length === 0) return res.status(404).json({ error: 'No studio found' });
    const studioId = studio.rows[0].id;

    // Class performance
    const classPerformance = await db.query(
      `SELECT c.name as class_name, c.max_capacity,
              COUNT(*) FILTER (WHERE b.status IN ('confirmed', 'completed')) as total_bookings,
              COUNT(*) FILTER (WHERE b.status = 'completed' OR b.checked_in_at IS NOT NULL) as completed,
              ROUND(AVG(ci.spots_booked)::numeric, 1) as avg_spots_booked
       FROM classes c
       LEFT JOIN class_instances ci ON ci.class_id = c.id
       LEFT JOIN bookings b ON b.class_instance_id = ci.id
       WHERE c.studio_id = $1 AND c.is_active = true
       GROUP BY c.id, c.name, c.max_capacity
       ORDER BY total_bookings DESC`,
      [studioId]
    );

    // Popular time slots
    const timeSlots = await db.query(
      `SELECT EXTRACT(HOUR FROM ci.start_time)::int as hour,
              EXTRACT(DOW FROM ci.date)::int as day_of_week,
              COUNT(*) as booking_count
       FROM bookings b
       JOIN class_instances ci ON b.class_instance_id = ci.id
       WHERE b.studio_id = $1 AND b.status IN ('confirmed', 'completed')
       GROUP BY hour, day_of_week
       ORDER BY booking_count DESC`,
      [studioId]
    );

    // Summary stats
    const summary = await db.query(
      `SELECT
         COUNT(*) as total_bookings,
         COUNT(*) FILTER (WHERE b.status = 'completed' OR b.checked_in_at IS NOT NULL) as completed,
         COUNT(*) FILTER (WHERE b.status = 'cancelled') as cancelled,
         COUNT(*) FILTER (WHERE b.status = 'no_show') as no_shows,
         SUM(b.credits_charged) FILTER (WHERE b.status IN ('confirmed', 'completed')) as total_credits,
         ROUND(AVG(ci.spots_booked)::numeric, 1) as avg_class_size
       FROM bookings b
       JOIN class_instances ci ON b.class_instance_id = ci.id
       WHERE b.studio_id = $1`,
      [studioId]
    );

    res.json({
      class_performance: classPerformance.rows,
      time_slots: timeSlots.rows,
      summary: summary.rows[0],
    });
  } catch (err) {
    next(err);
  }
});

// GET /studio-dashboard/classes - Studio's classes with schedules
router.get('/classes', async (req, res, next) => {
  try {
    const studio = await db.query('SELECT id FROM studios WHERE owner_id = $1 LIMIT 1', [req.user.id]);
    if (studio.rows.length === 0) return res.status(404).json({ error: 'No studio found' });

    const classes = await db.query(
      `SELECT c.*,
              json_agg(json_build_object(
                'id', sch.id, 'day_of_week', sch.day_of_week, 'specific_date', sch.specific_date,
                'start_time', sch.start_time, 'end_time', sch.end_time, 'is_recurring', sch.is_recurring
              ) ORDER BY sch.day_of_week, sch.start_time) FILTER (WHERE sch.id IS NOT NULL AND sch.is_cancelled = false) as schedules
       FROM classes c
       LEFT JOIN schedules sch ON sch.class_id = c.id
       WHERE c.studio_id = $1
       GROUP BY c.id
       ORDER BY c.name`,
      [studio.rows[0].id]
    );

    res.json({ classes: classes.rows });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
