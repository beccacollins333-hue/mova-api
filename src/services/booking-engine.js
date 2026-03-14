const crypto = require('crypto');
const db = require('../config/database');
const creditEngine = require('./credit-engine');
const { notify } = require('./notifications');

function toDateStr(d) {
  if (d instanceof Date) return d.toISOString().split('T')[0];
  if (typeof d === 'string' && d.includes('T')) return d.split('T')[0];
  return d;
}

const bookingEngine = {
  async createBooking(userId, classInstanceId) {
    const client = await db.getClient();
    try {
      await client.query('BEGIN');

      // Lock the class instance row to prevent overbooking
      const instanceResult = await client.query(
        `SELECT ci.*, c.name as class_name, s.name as studio_name, s.cancellation_window_hours
         FROM class_instances ci
         JOIN classes c ON ci.class_id = c.id
         JOIN studios s ON ci.studio_id = s.id
         WHERE ci.id = $1
         FOR UPDATE`,
        [classInstanceId]
      );

      if (instanceResult.rows.length === 0) {
        throw Object.assign(new Error('Class not found'), { status: 404 });
      }

      const instance = instanceResult.rows[0];

      if (instance.status !== 'scheduled') {
        throw Object.assign(new Error('Class is not available for booking'), { status: 400 });
      }

      if (instance.spots_booked >= instance.capacity) {
        throw Object.assign(new Error('Class is full'), { status: 400 });
      }

      // Check for existing booking
      const existing = await client.query(
        'SELECT id FROM bookings WHERE user_id = $1 AND class_instance_id = $2 AND status = $3',
        [userId, classInstanceId, 'confirmed']
      );
      if (existing.rows.length > 0) {
        throw Object.assign(new Error('Already booked for this class'), { status: 409 });
      }

      // Check for time conflicts
      const dateStr = toDateStr(instance.date);
      const classDateTime = new Date(`${dateStr}T${instance.start_time}`);
      const classEndTime = new Date(`${dateStr}T${instance.end_time}`);
      const conflicts = await client.query(
        `SELECT b.id FROM bookings b
         JOIN class_instances ci ON b.class_instance_id = ci.id
         WHERE b.user_id = $1 AND b.status = 'confirmed'
         AND ci.date = $2
         AND ci.start_time < $3 AND ci.end_time > $4`,
        [userId, instance.date, instance.end_time, instance.start_time]
      );
      if (conflicts.rows.length > 0) {
        throw Object.assign(new Error('You have a conflicting booking at this time'), { status: 409 });
      }

      // Check credit balance
      const balance = await creditEngine.getBalanceWithLock(client, userId);
      if (balance < instance.credit_cost) {
        throw Object.assign(new Error('Insufficient credits'), { status: 400 });
      }

      // Generate QR code token
      const qrCode = crypto.randomBytes(16).toString('hex');

      // Calculate cancellation deadline (12 hours before class start)
      const cancellationDeadline = new Date(`${dateStr}T${instance.start_time}`);
      cancellationDeadline.setHours(cancellationDeadline.getHours() - 12);

      // Create booking
      const bookingResult = await client.query(
        `INSERT INTO bookings (user_id, class_instance_id, studio_id, credits_charged, qr_code, cancellation_deadline)
         VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING *`,
        [userId, classInstanceId, instance.studio_id, instance.credit_cost, qrCode, cancellationDeadline]
      );

      // Increment spots booked
      await client.query(
        'UPDATE class_instances SET spots_booked = spots_booked + 1 WHERE id = $1',
        [classInstanceId]
      );

      // Deduct credits
      await creditEngine.addEntry(
        client, userId, 'deduction', -instance.credit_cost,
        `Booked: ${instance.class_name} at ${instance.studio_name}`,
        null, bookingResult.rows[0].id
      );

      await client.query('COMMIT');

      const bookingData = {
        ...bookingResult.rows[0],
        class_name: instance.class_name,
        studio_name: instance.studio_name,
        date: instance.date,
        start_time: instance.start_time,
        end_time: instance.end_time,
      };

      // Send notification (fire and forget)
      notify.bookingConfirmed(userId, {
        id: bookingData.id,
        className: instance.class_name,
        date: instance.date,
        startTime: instance.start_time,
        classInstanceId: classInstanceId,
      }).catch(err => console.error('[Notification] booking confirmed error:', err.message));

      // Check if credits are running low
      const newBalance = await creditEngine.getBalance(userId);
      if (newBalance <= 10 && newBalance >= 0) {
        notify.creditLow(userId, newBalance)
          .catch(err => console.error('[Notification] credit low error:', err.message));
      }

      return bookingData;
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  },

  async cancelBooking(userId, bookingId) {
    const client = await db.getClient();
    try {
      await client.query('BEGIN');

      const result = await client.query(
        `SELECT b.*, ci.date, ci.start_time, ci.credit_cost,
                s.cancellation_window_hours, c.name as class_name, s.name as studio_name
         FROM bookings b
         JOIN class_instances ci ON b.class_instance_id = ci.id
         JOIN studios s ON ci.studio_id = s.id
         JOIN classes c ON ci.class_id = c.id
         WHERE b.id = $1 AND b.user_id = $2 AND b.status = 'confirmed'
         FOR UPDATE`,
        [bookingId, userId]
      );

      if (result.rows.length === 0) {
        throw Object.assign(new Error('Booking not found'), { status: 404 });
      }

      const booking = result.rows[0];
      const now = new Date();
      const deadline = booking.cancellation_deadline
        ? new Date(booking.cancellation_deadline)
        : new Date(new Date(`${toDateStr(booking.date)}T${booking.start_time}`) - 12 * 60 * 60 * 1000);
      const isLate = now >= deadline;

      let feeCharged = 0;

      if (isLate) {
        // Late cancellation — no refund, credits forfeited
        feeCharged = booking.credits_charged;
        await client.query(
          `UPDATE bookings SET status = 'cancelled', cancelled_at = NOW(), late_cancelled = true, cancellation_fee_charged = $1 WHERE id = $2`,
          [feeCharged, bookingId]
        );
      } else {
        // Normal cancellation: full refund
        await creditEngine.addEntry(
          client, userId, 'refund', booking.credits_charged,
          `Cancellation refund: ${booking.class_name}`,
          null, bookingId
        );

        // Update booking status
        await client.query(
          'UPDATE bookings SET status = $1, cancelled_at = NOW(), cancellation_fee_charged = $2 WHERE id = $3',
          ['cancelled', feeCharged, bookingId]
        );
      }

      // Decrement spots
      await client.query(
        'UPDATE class_instances SET spots_booked = GREATEST(spots_booked - 1, 0) WHERE id = $1',
        [booking.class_instance_id]
      );

      await client.query('COMMIT');

      // Send cancellation notification
      notify.bookingCancelled(userId, {
        id: bookingId,
        className: booking.class_name,
        date: booking.date,
      }).catch(err => console.error('[Notification] booking cancelled error:', err.message));

      // Promote next person from waitlist (fire and forget)
      const waitlistService = require('./waitlist');
      waitlistService.promoteFromWaitlist(booking.class_instance_id)
        .catch(err => console.error('[Waitlist] Promotion error:', err.message));

      return { cancelled: true, fee_charged: feeCharged, credits_refunded: booking.credits_charged };
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  },

  async checkIn(bookingId, qrToken) {
    const result = await db.query(
      `UPDATE bookings SET checked_in_at = NOW(), status = 'completed'
       WHERE id = $1 AND qr_code = $2 AND status = 'confirmed' AND checked_in_at IS NULL
       RETURNING *`,
      [bookingId, qrToken]
    );

    if (result.rows.length === 0) {
      throw Object.assign(new Error('Invalid check-in: booking not found or already checked in'), { status: 400 });
    }

    // Update class instance status if needed
    await db.query(
      "UPDATE class_instances SET status = 'in_progress' WHERE id = $1 AND status = 'scheduled'",
      [result.rows[0].class_instance_id]
    );

    return result.rows[0];
  },

  async checkInByQr(qrToken) {
    const booking = await db.query(
      `SELECT b.*, ci.date, ci.start_time, ci.end_time,
              c.name as class_name, s.name as studio_name,
              u.first_name, u.last_name
       FROM bookings b
       JOIN class_instances ci ON b.class_instance_id = ci.id
       JOIN classes c ON ci.class_id = c.id
       JOIN studios s ON ci.studio_id = s.id
       JOIN users u ON b.user_id = u.id
       WHERE b.qr_code = $1 AND b.status = 'confirmed'`,
      [qrToken]
    );

    if (booking.rows.length === 0) {
      throw Object.assign(new Error('Invalid QR code or booking already completed'), { status: 400 });
    }

    return this.checkIn(booking.rows[0].id, qrToken);
  },

  async markNoShow(bookingId) {
    const client = await db.getClient();
    try {
      await client.query('BEGIN');

      const result = await client.query(
        `SELECT b.*, ci.credit_cost FROM bookings b
         JOIN class_instances ci ON b.class_instance_id = ci.id
         WHERE b.id = $1 AND b.status = 'confirmed'
         FOR UPDATE`,
        [bookingId]
      );

      if (result.rows.length === 0) return null;

      const booking = result.rows[0];

      // Mark as no-show
      await client.query(
        "UPDATE bookings SET status = 'no_show' WHERE id = $1",
        [bookingId]
      );

      // Charge no-show penalty (credits already deducted at booking)
      const penaltyCost = Math.ceil(booking.credits_charged * 0.25);
      const balance = await creditEngine.getBalanceWithLock(client, booking.user_id);
      const actualPenalty = Math.min(penaltyCost, Math.max(balance, 0));

      if (actualPenalty > 0) {
        await creditEngine.addEntry(
          client, booking.user_id, 'no_show_fee', -actualPenalty,
          `No-show penalty: ${actualPenalty} credits`,
          null, bookingId
        );
      }

      await client.query('COMMIT');

      // Send no-show notification
      notify.noShowNotification(booking.user_id, {
        id: bookingId,
        className: 'class',
      }).catch(err => console.error('[Notification] no-show error:', err.message));

      return { bookingId, penalty: actualPenalty };
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  },

  async getUserBookings(userId, status, upcoming = true, limit = 20, offset = 0) {
    let query = `
      SELECT b.*, b.cancellation_deadline, b.late_cancelled,
             ci.date, ci.start_time, ci.end_time, ci.credit_cost,
             c.name as class_name, c.instructor_name, c.category, c.duration_minutes,
             s.name as studio_name, s.slug as studio_slug, s.address, s.logo_url, s.cover_image_url
      FROM bookings b
      JOIN class_instances ci ON b.class_instance_id = ci.id
      JOIN classes c ON ci.class_id = c.id
      JOIN studios s ON ci.studio_id = s.id
      WHERE b.user_id = $1
    `;
    const params = [userId];
    let paramIdx = 2;

    if (status) {
      query += ` AND b.status = $${paramIdx}`;
      params.push(status);
      paramIdx++;
    }

    if (upcoming) {
      query += ` AND (ci.date > CURRENT_DATE OR (ci.date = CURRENT_DATE AND ci.start_time > CURRENT_TIME))`;
    }

    query += ` ORDER BY ci.date ${upcoming ? 'ASC' : 'DESC'}, ci.start_time ${upcoming ? 'ASC' : 'DESC'}`;
    query += ` LIMIT $${paramIdx} OFFSET $${paramIdx + 1}`;
    params.push(limit, offset);

    const result = await db.query(query, params);
    return result.rows;
  },
};

module.exports = bookingEngine;
