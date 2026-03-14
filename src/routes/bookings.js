const express = require('express');
const { z } = require('zod');
const db = require('../config/database');
const { authenticate } = require('../middleware/auth');
const validate = require('../middleware/validate');
const bookingEngine = require('../services/booking-engine');
const qrService = require('../services/qr');

const createBookingSchema = z.object({
  class_instance_id: z.string().uuid('Invalid class instance ID'),
});

const checkInSchema = z.object({
  qr_code: z.string().min(1, 'QR code is required'),
});

const router = express.Router();

// POST /bookings - Create a booking
router.post('/', authenticate, validate(createBookingSchema), async (req, res, next) => {
  try {
    const { class_instance_id } = req.body;

    const booking = await bookingEngine.createBooking(req.user.id, class_instance_id);
    const qrDataUrl = await qrService.generateQRDataUrl(booking.qr_code);

    res.status(201).json({ booking: { ...booking, qr_data_url: qrDataUrl } });
  } catch (err) {
    next(err);
  }
});

// DELETE /bookings/:id - Cancel a booking
router.delete('/:id', authenticate, async (req, res, next) => {
  try {
    const result = await bookingEngine.cancelBooking(req.user.id, req.params.id);
    res.json(result);
  } catch (err) {
    next(err);
  }
});

// POST /bookings/:id/check-in - Check in to a booking
router.post('/:id/check-in', validate(checkInSchema), async (req, res, next) => {
  try {
    const { qr_code } = req.body;
    const booking = await bookingEngine.checkIn(req.params.id, qr_code);
    res.json({ booking, message: 'Checked in successfully' });
  } catch (err) {
    next(err);
  }
});

// POST /bookings/check-in-qr - Check in via QR scan (studio-side)
router.post('/check-in-qr', validate(checkInSchema), async (req, res, next) => {
  try {
    const { qr_code } = req.body;
    const booking = await bookingEngine.checkInByQr(qr_code);

    // Get user details for the studio
    const user = await db.query(
      'SELECT first_name, last_name FROM users WHERE id = $1',
      [booking.user_id]
    );

    res.json({
      booking,
      user: user.rows[0],
      message: 'Check-in successful',
    });
  } catch (err) {
    next(err);
  }
});

// GET /bookings - List user's bookings
router.get('/', authenticate, async (req, res, next) => {
  try {
    const { status, upcoming = 'true', limit = 20, offset = 0 } = req.query;
    const bookings = await bookingEngine.getUserBookings(
      req.user.id,
      status || null,
      upcoming === 'true',
      parseInt(limit),
      parseInt(offset)
    );

    // Generate QR data URLs for upcoming confirmed bookings
    for (const booking of bookings) {
      if (booking.status === 'confirmed') {
        booking.qr_data_url = await qrService.generateQRDataUrl(booking.qr_code);
      }
    }

    res.json({ bookings });
  } catch (err) {
    next(err);
  }
});

// GET /bookings/waitlist - Get all user's waitlisted classes
router.get('/waitlist', authenticate, async (req, res, next) => {
  try {
    const result = await db.query(
      `SELECT w.*, ci.date, ci.start_time, ci.end_time, ci.capacity, ci.spots_booked, ci.credit_cost,
              c.name as class_name, c.instructor_name, c.category, c.duration_minutes,
              s.name as studio_name, s.slug as studio_slug, s.address, s.logo_url, s.cover_image_url
       FROM waitlist w
       JOIN class_instances ci ON w.class_instance_id = ci.id
       JOIN classes c ON ci.class_id = c.id
       JOIN studios s ON ci.studio_id = s.id
       WHERE w.user_id = $1 AND w.status = 'waiting'
       ORDER BY ci.date, ci.start_time`,
      [req.user.id]
    );
    res.json({ waitlist: result.rows });
  } catch (err) {
    next(err);
  }
});

// GET /bookings/:id - Single booking detail
router.get('/:id', authenticate, async (req, res, next) => {
  try {
    const result = await db.query(
      `SELECT b.*, ci.date, ci.start_time, ci.end_time, ci.credit_cost,
              c.name as class_name, c.instructor_name, c.category, c.duration_minutes, c.description as class_description,
              s.name as studio_name, s.slug as studio_slug, s.address, s.logo_url, s.latitude, s.longitude
       FROM bookings b
       JOIN class_instances ci ON b.class_instance_id = ci.id
       JOIN classes c ON ci.class_id = c.id
       JOIN studios s ON ci.studio_id = s.id
       WHERE b.id = $1 AND b.user_id = $2`,
      [req.params.id, req.user.id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Booking not found' });
    }

    const booking = result.rows[0];
    if (booking.status === 'confirmed') {
      booking.qr_data_url = await qrService.generateQRDataUrl(booking.qr_code);
    }

    res.json({ booking });
  } catch (err) {
    next(err);
  }
});

// POST /bookings/waitlist - Join waitlist for a full class
router.post('/waitlist', authenticate, validate(createBookingSchema), async (req, res, next) => {
  try {
    const waitlistService = require('../services/waitlist');
    const entry = await waitlistService.joinWaitlist(req.user.id, req.body.class_instance_id);
    res.status(201).json({ waitlist: entry, message: `You are #${entry.position} on the waitlist` });
  } catch (err) {
    next(err);
  }
});

// DELETE /bookings/waitlist/:classInstanceId - Leave waitlist
router.delete('/waitlist/:classInstanceId', authenticate, async (req, res, next) => {
  try {
    const waitlistService = require('../services/waitlist');
    const result = await waitlistService.leaveWaitlist(req.user.id, req.params.classInstanceId);
    res.json(result);
  } catch (err) {
    next(err);
  }
});

// GET /bookings/waitlist/:classInstanceId - Get waitlist status
router.get('/waitlist/:classInstanceId', authenticate, async (req, res, next) => {
  try {
    const waitlistService = require('../services/waitlist');
    const position = await waitlistService.getWaitlistPosition(req.user.id, req.params.classInstanceId);
    const count = await waitlistService.getWaitlistCount(req.params.classInstanceId);
    res.json({ on_waitlist: position !== null, position, total_waiting: count });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
