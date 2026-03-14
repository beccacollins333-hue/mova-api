const express = require('express');
const bcrypt = require('bcrypt');
const db = require('../config/database');
const { authenticate } = require('../middleware/auth');

const router = express.Router();

// PUT /users/profile - Update profile
router.put('/profile', authenticate, async (req, res, next) => {
  try {
    const fields = ['first_name', 'last_name', 'phone', 'date_of_birth', 'avatar_url'];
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

    values.push(req.user.id);
    const result = await db.query(
      `UPDATE users SET ${updates.join(', ')} WHERE id = $${idx}
       RETURNING id, email, phone, first_name, last_name, date_of_birth, avatar_url, role, referral_code, preferences`,
      values
    );

    res.json({ user: result.rows[0] });
  } catch (err) {
    next(err);
  }
});

// PUT /users/preferences - Update preferences (including preferred_categories)
router.put('/preferences', authenticate, async (req, res, next) => {
  try {
    const { notifications, email_marketing, dark_mode, preferred_categories } = req.body;
    const prefs = {};
    if (notifications !== undefined) prefs.notifications = notifications;
    if (email_marketing !== undefined) prefs.email_marketing = email_marketing;
    if (dark_mode !== undefined) prefs.dark_mode = dark_mode;
    if (preferred_categories !== undefined) prefs.preferred_categories = preferred_categories;

    const result = await db.query(
      `UPDATE users SET preferences = preferences || $1::jsonb WHERE id = $2
       RETURNING preferences`,
      [JSON.stringify(prefs), req.user.id]
    );

    res.json({ preferences: result.rows[0].preferences });
  } catch (err) {
    next(err);
  }
});

// PUT /users/password - Change password
router.put('/password', authenticate, async (req, res, next) => {
  try {
    const { current_password, new_password } = req.body;
    if (!current_password || !new_password) {
      return res.status(400).json({ error: 'Current and new password required' });
    }
    if (new_password.length < 8) {
      return res.status(400).json({ error: 'New password must be at least 8 characters' });
    }

    const user = await db.query('SELECT password_hash FROM users WHERE id = $1', [req.user.id]);
    const valid = await bcrypt.compare(current_password, user.rows[0].password_hash);
    if (!valid) {
      return res.status(401).json({ error: 'Current password is incorrect' });
    }

    const hash = await bcrypt.hash(new_password, 12);
    await db.query('UPDATE users SET password_hash = $1 WHERE id = $2', [hash, req.user.id]);

    res.json({ message: 'Password updated successfully' });
  } catch (err) {
    next(err);
  }
});

// PUT /users/push-token - Register push notification token
router.put('/push-token', authenticate, async (req, res, next) => {
  try {
    const { token } = req.body;
    await db.query('UPDATE users SET push_token = $1 WHERE id = $2', [token, req.user.id]);
    res.json({ message: 'Push token registered' });
  } catch (err) {
    next(err);
  }
});

// GET /users/favorites - List favorite studios
router.get('/favorites', authenticate, async (req, res, next) => {
  try {
    const result = await db.query(
      `SELECT s.id, s.name, s.slug, s.short_description, s.address, s.city,
              s.logo_url, s.cover_image_url, s.categories, s.credit_cost
       FROM favorites f
       JOIN studios s ON f.studio_id = s.id
       WHERE f.user_id = $1 AND s.is_active = true
       ORDER BY f.created_at DESC`,
      [req.user.id]
    );
    res.json({ favorites: result.rows });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
