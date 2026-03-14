const express = require('express');
const { z } = require('zod');
const db = require('../config/database');
const { authenticate } = require('../middleware/auth');

const router = express.Router();

const reviewSchema = z.object({
  booking_id: z.string().uuid(),
  rating: z.number().int().min(1).max(5),
  comment: z.string().max(2000).optional(),
});

// GET /reviews/mine - User's own reviews
router.get('/mine', authenticate, async (req, res, next) => {
  try {
    const { limit = 20, offset = 0 } = req.query;

    const result = await db.query(
      `SELECT r.*, s.name as studio_name, s.slug as studio_slug, s.logo_url as studio_logo
       FROM reviews r
       JOIN studios s ON r.studio_id = s.id
       WHERE r.user_id = $1
       ORDER BY r.created_at DESC
       LIMIT $2 OFFSET $3`,
      [req.user.id, parseInt(limit), parseInt(offset)]
    );

    const countResult = await db.query(
      'SELECT COUNT(*) FROM reviews WHERE user_id = $1',
      [req.user.id]
    );

    res.json({
      reviews: result.rows,
      total: parseInt(countResult.rows[0].count),
    });
  } catch (err) {
    next(err);
  }
});

// GET /studios/:studioId/reviews - Reviews for a studio
router.get('/studios/:studioId', async (req, res, next) => {
  try {
    const { limit = 20, offset = 0 } = req.query;

    const result = await db.query(
      `SELECT r.id, r.rating, r.comment, r.created_at,
              u.first_name, u.last_name, u.avatar_url
       FROM reviews r
       JOIN users u ON r.user_id = u.id
       WHERE r.studio_id = $1
       ORDER BY r.created_at DESC
       LIMIT $2 OFFSET $3`,
      [req.params.studioId, parseInt(limit), parseInt(offset)]
    );

    const stats = await db.query(
      `SELECT COUNT(*) as total_reviews,
              ROUND(AVG(rating)::numeric, 1) as avg_rating,
              COUNT(*) FILTER (WHERE rating = 5) as five_star,
              COUNT(*) FILTER (WHERE rating = 4) as four_star,
              COUNT(*) FILTER (WHERE rating = 3) as three_star,
              COUNT(*) FILTER (WHERE rating = 2) as two_star,
              COUNT(*) FILTER (WHERE rating = 1) as one_star
       FROM reviews WHERE studio_id = $1`,
      [req.params.studioId]
    );

    res.json({
      reviews: result.rows,
      stats: {
        total_reviews: parseInt(stats.rows[0].total_reviews),
        avg_rating: parseFloat(stats.rows[0].avg_rating) || 0,
        breakdown: {
          5: parseInt(stats.rows[0].five_star),
          4: parseInt(stats.rows[0].four_star),
          3: parseInt(stats.rows[0].three_star),
          2: parseInt(stats.rows[0].two_star),
          1: parseInt(stats.rows[0].one_star),
        },
      },
    });
  } catch (err) {
    next(err);
  }
});

// POST /studios/:studioId/reviews - Create a review
router.post('/studios/:studioId', authenticate, async (req, res, next) => {
  try {
    const parsed = reviewSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.errors[0].message });
    }

    const { booking_id, rating, comment } = parsed.data;

    // Verify the booking exists, belongs to this user, is completed, and is at this studio
    const booking = await db.query(
      `SELECT id FROM bookings
       WHERE id = $1 AND user_id = $2 AND studio_id = $3 AND status = 'completed'`,
      [booking_id, req.user.id, req.params.studioId]
    );

    if (booking.rows.length === 0) {
      return res.status(400).json({
        error: 'You can only review after completing a booking at this studio',
      });
    }

    // Check if already reviewed this booking
    const existing = await db.query(
      'SELECT 1 FROM reviews WHERE user_id = $1 AND booking_id = $2',
      [req.user.id, booking_id]
    );
    if (existing.rows.length > 0) {
      return res.status(409).json({ error: 'You already reviewed this booking' });
    }

    const result = await db.query(
      `INSERT INTO reviews (user_id, studio_id, booking_id, rating, comment)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING *`,
      [req.user.id, req.params.studioId, booking_id, rating, comment]
    );

    res.status(201).json({ review: result.rows[0] });
  } catch (err) {
    next(err);
  }
});

// PUT /reviews/:id - Edit own review
router.put('/:id', authenticate, async (req, res, next) => {
  try {
    const review = await db.query(
      'SELECT * FROM reviews WHERE id = $1 AND user_id = $2',
      [req.params.id, req.user.id]
    );
    if (review.rows.length === 0) {
      return res.status(404).json({ error: 'Review not found' });
    }

    const { rating, comment } = req.body;
    const updates = [];
    const values = [];
    let idx = 1;

    if (rating !== undefined) {
      if (rating < 1 || rating > 5) return res.status(400).json({ error: 'Rating must be 1-5' });
      updates.push(`rating = $${idx}`);
      values.push(rating);
      idx++;
    }
    if (comment !== undefined) {
      updates.push(`comment = $${idx}`);
      values.push(comment);
      idx++;
    }

    if (updates.length === 0) return res.status(400).json({ error: 'No fields to update' });

    values.push(req.params.id);
    const result = await db.query(
      `UPDATE reviews SET ${updates.join(', ')} WHERE id = $${idx} RETURNING *`,
      values
    );

    res.json({ review: result.rows[0] });
  } catch (err) {
    next(err);
  }
});

// DELETE /reviews/:id - Delete own review
router.delete('/:id', authenticate, async (req, res, next) => {
  try {
    const result = await db.query(
      'DELETE FROM reviews WHERE id = $1 AND user_id = $2 RETURNING id',
      [req.params.id, req.user.id]
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Review not found' });
    }
    res.json({ message: 'Review deleted' });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
