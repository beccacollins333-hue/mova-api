const express = require('express');
const { z } = require('zod');
const db = require('../config/database');
const { authenticate, requireRole, optionalAuth } = require('../middleware/auth');

const router = express.Router();

// GET /studios - List/search studios
router.get('/', optionalAuth, async (req, res, next) => {
  try {
    const { category, city, lat, lng, radius_km, search, limit = 50, offset = 0 } = req.query;

    let query = `
      SELECT s.id, s.name, s.slug, s.short_description, s.address, s.city, s.country,
             s.latitude, s.longitude, s.logo_url, s.cover_image_url, s.gallery,
             s.categories, s.amenities, s.credit_cost, s.is_featured,
             COALESCE((SELECT ROUND(AVG(r.rating)::numeric, 1) FROM reviews r WHERE r.studio_id = s.id), 0) as avg_rating,
             COALESCE((SELECT COUNT(*) FROM reviews r WHERE r.studio_id = s.id), 0)::int as review_count
    `;
    const params = [];
    let paramIdx = 1;

    // Add distance if lat/lng provided
    if (lat && lng) {
      query += `, earth_distance(ll_to_earth($${paramIdx}, $${paramIdx + 1}), ll_to_earth(s.latitude, s.longitude)) / 1000 as distance_km`;
      params.push(parseFloat(lat), parseFloat(lng));
      paramIdx += 2;
    }

    // Add favorite status if authenticated
    if (req.user) {
      query += `, EXISTS(SELECT 1 FROM favorites f WHERE f.user_id = $${paramIdx} AND f.studio_id = s.id) as is_favorite`;
      params.push(req.user.id);
      paramIdx++;
    }

    query += ` FROM studios s WHERE s.is_active = true`;

    if (category) {
      query += ` AND s.categories @> $${paramIdx}::jsonb`;
      params.push(JSON.stringify([category]));
      paramIdx++;
    }

    if (city) {
      query += ` AND s.city ILIKE $${paramIdx}`;
      params.push(`%${city}%`);
      paramIdx++;
    }

    if (search) {
      query += ` AND (s.name ILIKE $${paramIdx} OR s.short_description ILIKE $${paramIdx})`;
      params.push(`%${search}%`);
      paramIdx++;
    }

    if (lat && lng && radius_km) {
      query += ` AND earth_distance(ll_to_earth($1, $2), ll_to_earth(s.latitude, s.longitude)) / 1000 < $${paramIdx}`;
      params.push(parseFloat(radius_km));
      paramIdx++;
    }

    if (lat && lng) {
      query += ` ORDER BY distance_km ASC`;
    } else {
      query += ` ORDER BY s.is_featured DESC, s.name ASC`;
    }

    query += ` LIMIT $${paramIdx} OFFSET $${paramIdx + 1}`;
    params.push(parseInt(limit), parseInt(offset));

    const result = await db.query(query, params);
    res.json({ studios: result.rows });
  } catch (err) {
    next(err);
  }
});

// GET /studios/amenities - Standard amenities list
router.get('/amenities', (req, res) => {
  res.json({
    amenities: [
      'parking', 'showers', 'lockers', 'wifi', 'towels',
      'water', 'changing_rooms', 'retail', 'cafe', 'child_care',
      'mat_rental', 'bike_storage', 'disabled_access', 'air_conditioning',
    ],
  });
});

// GET /studios/:slug - Studio detail
router.get('/:slug', optionalAuth, async (req, res, next) => {
  try {
    const result = await db.query(
      `SELECT s.*,
              COALESCE((SELECT ROUND(AVG(r.rating)::numeric, 1) FROM reviews r WHERE r.studio_id = s.id), 0) as avg_rating,
              COALESCE((SELECT COUNT(*) FROM reviews r WHERE r.studio_id = s.id), 0)::int as review_count
       FROM studios s WHERE s.slug = $1 AND s.is_active = true`,
      [req.params.slug]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Studio not found' });
    }

    const studio = result.rows[0];

    // Get upcoming classes
    const classes = await db.query(
      `SELECT ci.id as instance_id, ci.date, ci.start_time, ci.end_time,
              ci.capacity, ci.spots_booked, ci.credit_cost, ci.status,
              c.id as class_id, c.name, c.description, c.instructor_name,
              c.category, c.duration_minutes
       FROM class_instances ci
       JOIN classes c ON ci.class_id = c.id
       WHERE ci.studio_id = $1 AND ci.status = 'scheduled'
       AND (ci.date > CURRENT_DATE OR (ci.date = CURRENT_DATE AND ci.start_time > CURRENT_TIME))
       ORDER BY ci.date ASC, ci.start_time ASC
       LIMIT 50`,
      [studio.id]
    );

    // Check favorite status
    let isFavorite = false;
    if (req.user) {
      const fav = await db.query(
        'SELECT 1 FROM favorites WHERE user_id = $1 AND studio_id = $2',
        [req.user.id, studio.id]
      );
      isFavorite = fav.rows.length > 0;
    }

    res.json({
      studio: { ...studio, is_favorite: isFavorite, upcoming_classes: classes.rows },
    });
  } catch (err) {
    next(err);
  }
});

// POST /studios/:id/favorite - Toggle favorite
router.post('/:id/favorite', authenticate, async (req, res, next) => {
  try {
    const existing = await db.query(
      'SELECT 1 FROM favorites WHERE user_id = $1 AND studio_id = $2',
      [req.user.id, req.params.id]
    );

    if (existing.rows.length > 0) {
      await db.query('DELETE FROM favorites WHERE user_id = $1 AND studio_id = $2', [req.user.id, req.params.id]);
      res.json({ favorited: false });
    } else {
      await db.query('INSERT INTO favorites (user_id, studio_id) VALUES ($1, $2)', [req.user.id, req.params.id]);
      res.json({ favorited: true });
    }
  } catch (err) {
    next(err);
  }
});

// GET /studios/:id/schedule - Full schedule for a studio
router.get('/:id/schedule', async (req, res, next) => {
  try {
    const { from_date, to_date } = req.query;
    const fromDate = from_date || new Date().toISOString().split('T')[0];
    const toDate = to_date || new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];

    const result = await db.query(
      `SELECT ci.id as instance_id, ci.date, ci.start_time, ci.end_time,
              ci.capacity, ci.spots_booked, ci.credit_cost, ci.status,
              c.id as class_id, c.name, c.description, c.instructor_name,
              c.category, c.duration_minutes
       FROM class_instances ci
       JOIN classes c ON ci.class_id = c.id
       WHERE ci.studio_id = $1 AND ci.date >= $2 AND ci.date <= $3
       AND ci.status = 'scheduled'
       ORDER BY ci.date ASC, ci.start_time ASC`,
      [req.params.id, fromDate, toDate]
    );

    res.json({ schedule: result.rows });
  } catch (err) {
    next(err);
  }
});

// --- Studio Owner Routes ---

// POST /studios - Create studio (admin only)
router.post('/', authenticate, requireRole('admin'), async (req, res, next) => {
  try {
    const { name, slug, description, short_description, address, city, country,
            latitude, longitude, categories, amenities, credit_cost, owner_id } = req.body;

    const result = await db.query(
      `INSERT INTO studios (name, slug, description, short_description, address, city, country,
                           latitude, longitude, categories, amenities, credit_cost, owner_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
       RETURNING *`,
      [name, slug, description, short_description, address, city || 'Kelowna', country || 'Canada',
       latitude, longitude, JSON.stringify(categories || []), JSON.stringify(amenities || []),
       credit_cost || 6, owner_id]
    );

    res.status(201).json({ studio: result.rows[0] });
  } catch (err) {
    next(err);
  }
});

// PUT /studios/:id - Update studio (owner or admin)
router.put('/:id', authenticate, async (req, res, next) => {
  try {
    // Verify ownership or admin
    if (req.user.role !== 'admin') {
      const studio = await db.query('SELECT owner_id FROM studios WHERE id = $1', [req.params.id]);
      if (studio.rows.length === 0 || studio.rows[0].owner_id !== req.user.id) {
        return res.status(403).json({ error: 'Not authorized to edit this studio' });
      }
    }

    const fields = ['name', 'description', 'short_description', 'address', 'phone', 'email',
                     'website', 'logo_url', 'cover_image_url', 'categories', 'amenities',
                     'credit_cost', 'cancellation_window_hours', 'advance_booking_days'];
    if (req.user.role === 'admin') fields.push('owner_id');

    const updates = [];
    const values = [];
    let idx = 1;

    for (const field of fields) {
      if (req.body[field] !== undefined) {
        const val = ['categories', 'amenities', 'gallery'].includes(field)
          ? JSON.stringify(req.body[field]) : req.body[field];
        updates.push(`${field} = $${idx}`);
        values.push(val);
        idx++;
      }
    }

    if (updates.length === 0) {
      return res.status(400).json({ error: 'No fields to update' });
    }

    values.push(req.params.id);
    const result = await db.query(
      `UPDATE studios SET ${updates.join(', ')} WHERE id = $${idx} RETURNING *`,
      values
    );

    res.json({ studio: result.rows[0] });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
