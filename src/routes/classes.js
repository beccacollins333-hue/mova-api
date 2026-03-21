const express = require('express');
const db = require('../config/database');
const { authenticate, requireRole } = require('../middleware/auth');

const router = express.Router();

// GET /classes/upcoming - Browse upcoming classes across all studios
router.get('/upcoming', async (req, res, next) => {
  try {
    const { category, city, date, limit = 200, offset = 0 } = req.query;
    const targetDate = date || new Date().toISOString().split('T')[0];

    let query = `
      SELECT ci.id as instance_id, ci.date, ci.start_time, ci.end_time,
             ci.capacity, ci.spots_booked, ci.credit_cost, ci.status,
             ci.is_peak, ci.base_credit_cost, ci.peak_multiplier,
             (ci.capacity - ci.spots_booked) as spots_remaining,
             c.id as class_id, c.name, c.instructor_name, c.category,
             c.duration_minutes, c.description,
             s.id as studio_id, s.name as studio_name, s.slug as studio_slug,
             s.address, s.logo_url, s.cover_image_url as studio_cover_image_url, s.latitude, s.longitude
      FROM class_instances ci
      JOIN classes c ON ci.class_id = c.id
      JOIN studios s ON ci.studio_id = s.id
      WHERE ci.status = 'scheduled' AND s.is_active = true
      AND ci.date >= $1
    `;
    const params = [targetDate];
    let paramIdx = 2;

    if (category) {
      query += ` AND c.category = $${paramIdx}`;
      params.push(category);
      paramIdx++;
    }

    if (city) {
      query += ` AND s.city ILIKE $${paramIdx}`;
      params.push(`%${city}%`);
      paramIdx++;
    }

    query += ` ORDER BY ci.date ASC, ci.start_time ASC LIMIT $${paramIdx} OFFSET $${paramIdx + 1}`;
    params.push(parseInt(limit), parseInt(offset));

    const result = await db.query(query, params);
    res.json({ classes: result.rows });
  } catch (err) {
    next(err);
  }
});

// GET /classes/by-date - Get all class instances for a specific date
router.get('/by-date', async (req, res, next) => {
  try {
    const { date } = req.query;
    if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      return res.status(400).json({ error: 'date query param required (YYYY-MM-DD)' });
    }

    const result = await db.query(`
      SELECT ci.id as instance_id, ci.date, ci.start_time, ci.end_time,
             ci.capacity, ci.spots_booked, ci.credit_cost, ci.status,
             ci.is_peak, ci.base_credit_cost, ci.peak_multiplier,
             (ci.capacity - ci.spots_booked) as spots_remaining,
             c.id as class_id, c.name, c.instructor_name, c.category,
             c.duration_minutes, c.description,
             s.id as studio_id, s.name as studio_name, s.slug as studio_slug,
             s.address, s.logo_url, s.cover_image_url as studio_cover_image_url, s.latitude, s.longitude
      FROM class_instances ci
      JOIN classes c ON ci.class_id = c.id
      JOIN studios s ON ci.studio_id = s.id
      WHERE ci.status = 'scheduled' AND s.is_active = true
      AND ci.date = $1
      ORDER BY ci.start_time ASC
    `, [date]);

    res.json({ classes: result.rows });
  } catch (err) {
    next(err);
  }
});

// GET /classes/categories - List all available categories
router.get('/categories', async (req, res, next) => {
  try {
    const result = await db.query(
      "SELECT DISTINCT category FROM classes WHERE is_active = true AND category IS NOT NULL ORDER BY category"
    );
    res.json({ categories: result.rows.map(r => r.category) });
  } catch (err) {
    next(err);
  }
});

// GET /classes/recommended - Personalized recommendations based on user preferences
router.get('/recommended', authenticate, async (req, res, next) => {
  try {
    const { limit = 20, offset = 0 } = req.query;

    // Get user preferences and favorites
    const user = await db.query('SELECT preferences FROM users WHERE id = $1', [req.user.id]);
    const prefs = user.rows[0]?.preferences || {};
    const preferredCategories = prefs.preferred_categories || [];

    const favorites = await db.query(
      'SELECT studio_id FROM favorites WHERE user_id = $1',
      [req.user.id]
    );
    const favoriteIds = favorites.rows.map(r => r.studio_id);

    let query = `
      SELECT ci.id as instance_id, ci.date, ci.start_time, ci.end_time,
             ci.capacity, ci.spots_booked, ci.credit_cost, ci.status,
             ci.is_peak, ci.base_credit_cost, ci.peak_multiplier,
             c.id as class_id, c.name, c.instructor_name, c.category,
             c.duration_minutes, c.difficulty_level,
             s.id as studio_id, s.name as studio_name, s.slug as studio_slug,
             s.address, s.logo_url, s.cover_image_url as studio_cover_image_url,
             CASE
               WHEN s.id = ANY($1::uuid[]) THEN 2
               ELSE 0
             END +
             CASE
               WHEN c.category = ANY($2::text[]) THEN 3
               ELSE 0
             END as relevance_score
      FROM class_instances ci
      JOIN classes c ON ci.class_id = c.id
      JOIN studios s ON ci.studio_id = s.id
      WHERE ci.status = 'scheduled' AND s.is_active = true
      AND ci.date >= CURRENT_DATE
      AND (ci.date > CURRENT_DATE OR ci.start_time > CURRENT_TIME)
      ORDER BY relevance_score DESC, ci.date ASC, ci.start_time ASC
      LIMIT $3 OFFSET $4
    `;

    const result = await db.query(query, [
      favoriteIds.length > 0 ? favoriteIds : ['00000000-0000-0000-0000-000000000000'],
      preferredCategories.length > 0 ? preferredCategories : ['__none__'],
      parseInt(limit),
      parseInt(offset),
    ]);

    res.json({ classes: result.rows });
  } catch (err) {
    next(err);
  }
});

// --- Studio Owner Routes ---

// POST /classes - Create a class (studio owner or admin)
router.post('/', authenticate, requireRole('studio_owner', 'admin'), async (req, res, next) => {
  try {
    const { studio_id, name, description, instructor_name, instructor_bio, category, difficulty_level, credit_cost, max_capacity, duration_minutes, image_url } = req.body;

    // Verify ownership
    if (req.user.role === 'studio_owner') {
      const studio = await db.query('SELECT owner_id FROM studios WHERE id = $1', [studio_id]);
      if (studio.rows.length === 0 || studio.rows[0].owner_id !== req.user.id) {
        return res.status(403).json({ error: 'Not authorized for this studio' });
      }
    }

    const result = await db.query(
      `INSERT INTO classes (studio_id, name, description, instructor_name, instructor_bio, category, difficulty_level, credit_cost, max_capacity, duration_minutes, image_url)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) RETURNING *`,
      [studio_id, name, description, instructor_name, instructor_bio, category, difficulty_level || 'all_levels', credit_cost, max_capacity || 20, duration_minutes || 60, image_url]
    );

    res.status(201).json({ class: result.rows[0] });
  } catch (err) {
    next(err);
  }
});

// PUT /classes/:id - Update a class
router.put('/:id', authenticate, requireRole('studio_owner', 'admin'), async (req, res, next) => {
  try {
    const cls = await db.query(
      'SELECT c.*, s.owner_id FROM classes c JOIN studios s ON c.studio_id = s.id WHERE c.id = $1',
      [req.params.id]
    );
    if (cls.rows.length === 0) return res.status(404).json({ error: 'Class not found' });
    if (req.user.role === 'studio_owner' && cls.rows[0].owner_id !== req.user.id) {
      return res.status(403).json({ error: 'Not authorized' });
    }

    const fields = ['name', 'description', 'instructor_name', 'instructor_bio', 'category', 'difficulty_level', 'credit_cost', 'max_capacity', 'duration_minutes', 'image_url', 'is_active'];
    const updates = [];
    const values = [];
    let idx = 1;

    for (const field of fields) {
      if (req.body[field] !== undefined) {
        updates.push(`${field} = $${idx}`);
        values.push(req.body[field]);
        idx++;
      }
    }

    if (updates.length === 0) return res.status(400).json({ error: 'No fields to update' });

    values.push(req.params.id);
    const result = await db.query(
      `UPDATE classes SET ${updates.join(', ')} WHERE id = $${idx} RETURNING *`,
      values
    );

    res.json({ class: result.rows[0] });
  } catch (err) {
    next(err);
  }
});

// POST /classes/:id/schedules - Add schedule to a class
router.post('/:id/schedules', authenticate, requireRole('studio_owner', 'admin'), async (req, res, next) => {
  try {
    const { day_of_week, specific_date, start_time, end_time, is_recurring, override_capacity, override_credit_cost } = req.body;

    const result = await db.query(
      `INSERT INTO schedules (class_id, day_of_week, specific_date, start_time, end_time, is_recurring, override_capacity, override_credit_cost)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING *`,
      [req.params.id, day_of_week, specific_date, start_time, end_time, is_recurring !== false, override_capacity, override_credit_cost]
    );

    res.status(201).json({ schedule: result.rows[0] });
  } catch (err) {
    next(err);
  }
});

// DELETE /classes/:id/schedules/:scheduleId - Cancel a schedule
router.delete('/:id/schedules/:scheduleId', authenticate, requireRole('studio_owner', 'admin'), async (req, res, next) => {
  try {
    await db.query('UPDATE schedules SET is_cancelled = true WHERE id = $1 AND class_id = $2', [req.params.scheduleId, req.params.id]);
    res.json({ message: 'Schedule cancelled' });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
