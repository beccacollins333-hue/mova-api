const express = require('express');
const { authenticate, requireRole } = require('../middleware/auth');
const {
  registerPushToken,
  getNotifications,
  markAsRead,
  markAllAsRead,
  sendBulkNotifications,
} = require('../services/notifications');

const router = express.Router();

// Register push token
router.post('/register-token', authenticate, async (req, res, next) => {
  try {
    const { token } = req.body;
    if (!token) return res.status(400).json({ error: 'Push token is required' });
    await registerPushToken(req.user.id, token);
    res.json({ message: 'Push token registered' });
  } catch (err) {
    next(err);
  }
});

// Get user's notifications
router.get('/', authenticate, async (req, res, next) => {
  try {
    const { limit = 20, offset = 0, unread_only } = req.query;
    const result = await getNotifications(req.user.id, {
      limit: parseInt(limit),
      offset: parseInt(offset),
      unreadOnly: unread_only === 'true',
    });
    res.json(result);
  } catch (err) {
    next(err);
  }
});

// Mark notification as read
router.put('/:id/read', authenticate, async (req, res, next) => {
  try {
    await markAsRead(req.user.id, req.params.id);
    res.json({ message: 'Notification marked as read' });
  } catch (err) {
    next(err);
  }
});

// Mark all as read
router.put('/read-all', authenticate, async (req, res, next) => {
  try {
    await markAllAsRead(req.user.id);
    res.json({ message: 'All notifications marked as read' });
  } catch (err) {
    next(err);
  }
});

// Admin: send notification to users
router.post('/send', authenticate, requireRole('admin'), async (req, res, next) => {
  try {
    const { user_ids, title, body, type = 'admin_message' } = req.body;
    if (!title || !body) return res.status(400).json({ error: 'Title and body are required' });

    const db = require('../config/database');
    let targetIds = user_ids;

    if (!targetIds || targetIds.length === 0) {
      // Send to all active users
      const result = await db.query('SELECT id FROM users WHERE is_active = true');
      targetIds = result.rows.map(r => r.id);
    }

    await sendBulkNotifications(targetIds, type, title, body);
    res.json({ message: `Notification sent to ${targetIds.length} users` });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
