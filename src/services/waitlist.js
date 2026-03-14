const db = require('../config/database');
const { notify } = require('./notifications');

const waitlist = {
  async joinWaitlist(userId, classInstanceId) {
    // Check class exists and is full
    const instance = await db.query(
      `SELECT ci.*, c.name as class_name, s.name as studio_name
       FROM class_instances ci
       JOIN classes c ON ci.class_id = c.id
       JOIN studios s ON ci.studio_id = s.id
       WHERE ci.id = $1`,
      [classInstanceId]
    );

    if (instance.rows.length === 0) {
      throw Object.assign(new Error('Class not found'), { status: 404 });
    }

    const cls = instance.rows[0];
    if (cls.spots_booked < cls.capacity) {
      throw Object.assign(new Error('Class is not full — book directly instead'), { status: 400 });
    }

    // Check not already on waitlist
    const existing = await db.query(
      "SELECT id FROM waitlist WHERE user_id = $1 AND class_instance_id = $2 AND status = 'waiting'",
      [userId, classInstanceId]
    );
    if (existing.rows.length > 0) {
      throw Object.assign(new Error('Already on waitlist for this class'), { status: 409 });
    }

    // Check not already booked
    const booked = await db.query(
      "SELECT id FROM bookings WHERE user_id = $1 AND class_instance_id = $2 AND status = 'confirmed'",
      [userId, classInstanceId]
    );
    if (booked.rows.length > 0) {
      throw Object.assign(new Error('Already booked for this class'), { status: 409 });
    }

    // Get next position
    const posResult = await db.query(
      "SELECT COALESCE(MAX(position), 0) + 1 as next_pos FROM waitlist WHERE class_instance_id = $1 AND status = 'waiting'",
      [classInstanceId]
    );

    const position = posResult.rows[0].next_pos;

    const result = await db.query(
      `INSERT INTO waitlist (user_id, class_instance_id, position)
       VALUES ($1, $2, $3) RETURNING *`,
      [userId, classInstanceId, position]
    );

    return {
      ...result.rows[0],
      class_name: cls.class_name,
      studio_name: cls.studio_name,
    };
  },

  async leaveWaitlist(userId, classInstanceId) {
    const result = await db.query(
      "UPDATE waitlist SET status = 'cancelled' WHERE user_id = $1 AND class_instance_id = $2 AND status = 'waiting' RETURNING *",
      [userId, classInstanceId]
    );

    if (result.rows.length === 0) {
      throw Object.assign(new Error('Not on waitlist for this class'), { status: 404 });
    }

    return { removed: true };
  },

  async promoteFromWaitlist(classInstanceId) {
    // Find the next person on the waitlist
    const next = await db.query(
      `SELECT w.*, u.first_name, u.last_name
       FROM waitlist w
       JOIN users u ON w.user_id = u.id
       WHERE w.class_instance_id = $1 AND w.status = 'waiting'
       ORDER BY w.position ASC LIMIT 1`,
      [classInstanceId]
    );

    if (next.rows.length === 0) return null;

    const entry = next.rows[0];

    // Try to auto-book them
    try {
      const bookingEngine = require('./booking-engine');
      const booking = await bookingEngine.createBooking(entry.user_id, classInstanceId);

      // Mark as promoted
      await db.query(
        "UPDATE waitlist SET status = 'promoted', promoted_at = NOW() WHERE id = $1",
        [entry.id]
      );

      // Notify user
      const instance = await db.query(
        `SELECT ci.date, ci.start_time, c.name as class_name
         FROM class_instances ci
         JOIN classes c ON ci.class_id = c.id
         WHERE ci.id = $1`,
        [classInstanceId]
      );

      if (instance.rows.length > 0) {
        const cls = instance.rows[0];
        notify.bookingConfirmed(entry.user_id, {
          id: booking.id,
          className: cls.class_name,
          date: cls.date,
          startTime: cls.start_time,
          classInstanceId,
        }).catch(err => console.error('[Waitlist] Notification error:', err.message));
      }

      console.log(`[Waitlist] Promoted user ${entry.first_name} ${entry.last_name} for class instance ${classInstanceId}`);
      return booking;
    } catch (err) {
      // If booking fails (insufficient credits, etc.), skip and try next
      console.error(`[Waitlist] Could not auto-book user ${entry.user_id}:`, err.message);
      await db.query(
        "UPDATE waitlist SET status = 'skipped' WHERE id = $1",
        [entry.id]
      );
      // Try the next person
      return this.promoteFromWaitlist(classInstanceId);
    }
  },

  async getWaitlistPosition(userId, classInstanceId) {
    const result = await db.query(
      "SELECT position FROM waitlist WHERE user_id = $1 AND class_instance_id = $2 AND status = 'waiting'",
      [userId, classInstanceId]
    );
    return result.rows.length > 0 ? result.rows[0].position : null;
  },

  async getWaitlistCount(classInstanceId) {
    const result = await db.query(
      "SELECT COUNT(*) FROM waitlist WHERE class_instance_id = $1 AND status = 'waiting'",
      [classInstanceId]
    );
    return parseInt(result.rows[0].count);
  },
};

module.exports = waitlist;
