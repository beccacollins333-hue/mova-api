const { Expo } = require('expo-server-sdk');
const db = require('../config/database');

const expo = new Expo();

async function registerPushToken(userId, token) {
  if (!Expo.isExpoPushToken(token)) {
    throw new Error('Invalid Expo push token');
  }
  await db.query('UPDATE users SET push_token = $1 WHERE id = $2', [token, userId]);
}

async function sendNotification(userId, type, title, body, data = {}) {
  const client = await db.pool.connect();
  try {
    await client.query('BEGIN');

    // Save to notifications table
    await client.query(
      `INSERT INTO notifications (user_id, type, title, body, data, sent_at)
       VALUES ($1, $2, $3, $4, $5, NOW())`,
      [userId, type, title, body, JSON.stringify(data)]
    );

    // Get push token
    const result = await client.query(
      `SELECT push_token, preferences FROM users WHERE id = $1`,
      [userId]
    );

    const user = result.rows[0];
    if (user?.push_token && user.preferences?.notifications !== false) {
      try {
        await expo.sendPushNotificationsAsync([{
          to: user.push_token,
          sound: 'default',
          title,
          body,
          data: { type, ...data },
        }]);
      } catch (err) {
        console.error(`[Notifications] Push failed for user ${userId}:`, err.message);
      }
    }

    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

async function sendBulkNotifications(userIds, type, title, body, data = {}) {
  const result = await db.query(
    `SELECT id, push_token, preferences FROM users WHERE id = ANY($1)`,
    [userIds]
  );

  const messages = [];
  const dbInserts = [];

  for (const user of result.rows) {
    dbInserts.push(
      db.query(
        `INSERT INTO notifications (user_id, type, title, body, data, sent_at)
         VALUES ($1, $2, $3, $4, $5, NOW())`,
        [user.id, type, title, body, JSON.stringify(data)]
      )
    );

    if (user.push_token && user.preferences?.notifications !== false) {
      messages.push({
        to: user.push_token,
        sound: 'default',
        title,
        body,
        data: { type, ...data },
      });
    }
  }

  await Promise.all(dbInserts);

  if (messages.length > 0) {
    const chunks = expo.chunkPushNotifications(messages);
    for (const chunk of chunks) {
      try {
        await expo.sendPushNotificationsAsync(chunk);
      } catch (err) {
        console.error('[Notifications] Bulk push error:', err.message);
      }
    }
  }
}

async function getNotifications(userId, { limit = 20, offset = 0, unreadOnly = false } = {}) {
  let query = `
    SELECT id, type, title, body, data, read, sent_at, created_at
    FROM notifications WHERE user_id = $1
  `;
  const params = [userId];
  let idx = 2;

  if (unreadOnly) {
    query += ` AND read = false`;
  }

  query += ` ORDER BY created_at DESC LIMIT $${idx} OFFSET $${idx + 1}`;
  params.push(limit, offset);

  const result = await db.query(query, params);

  const countQuery = unreadOnly
    ? `SELECT COUNT(*) FROM notifications WHERE user_id = $1 AND read = false`
    : `SELECT COUNT(*) FROM notifications WHERE user_id = $1`;
  const count = await db.query(countQuery, [userId]);

  return {
    notifications: result.rows,
    total: parseInt(count.rows[0].count),
    unread: parseInt((await db.query(
      'SELECT COUNT(*) FROM notifications WHERE user_id = $1 AND read = false', [userId]
    )).rows[0].count),
  };
}

async function markAsRead(userId, notificationId) {
  const result = await db.query(
    'UPDATE notifications SET read = true WHERE id = $1 AND user_id = $2 RETURNING id',
    [notificationId, userId]
  );
  if (result.rows.length === 0) throw new Error('Notification not found');
  return result.rows[0];
}

async function markAllAsRead(userId) {
  await db.query(
    'UPDATE notifications SET read = true WHERE user_id = $1 AND read = false',
    [userId]
  );
}

// Notification templates
const notify = {
  async bookingConfirmed(userId, booking) {
    await sendNotification(userId, 'booking_confirmed',
      'Booking Confirmed',
      `Your ${booking.className} class on ${booking.date} at ${booking.startTime} is confirmed.`,
      { bookingId: booking.id, classInstanceId: booking.classInstanceId }
    );
  },

  async bookingCancelled(userId, booking) {
    await sendNotification(userId, 'booking_cancelled',
      'Booking Cancelled',
      `Your ${booking.className} class on ${booking.date} has been cancelled.`,
      { bookingId: booking.id }
    );
  },

  async classReminder(userId, booking) {
    await sendNotification(userId, 'class_reminder',
      'Class in 1 Hour',
      `Your ${booking.className} class starts at ${booking.startTime}. Don't forget your QR code!`,
      { bookingId: booking.id, classInstanceId: booking.classInstanceId }
    );
  },

  async noShowNotification(userId, booking) {
    await sendNotification(userId, 'no_show',
      'Missed Class',
      `You were marked as a no-show for ${booking.className}. A penalty fee has been applied.`,
      { bookingId: booking.id }
    );
  },

  async creditLow(userId, balance) {
    await sendNotification(userId, 'credit_low',
      'Credits Running Low',
      `You have ${balance} credits remaining. Consider upgrading your plan!`,
      { balance }
    );
  },

  async subscriptionRenewal(userId, plan, daysUntil) {
    await sendNotification(userId, 'subscription_renewal',
      'Subscription Renewing Soon',
      `Your ${plan.name} plan renews in ${daysUntil} days.`,
      { planId: plan.id }
    );
  },
};

module.exports = {
  registerPushToken,
  sendNotification,
  sendBulkNotifications,
  getNotifications,
  markAsRead,
  markAllAsRead,
  notify,
};
