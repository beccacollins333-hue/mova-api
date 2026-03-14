const cron = require('node-cron');
const db = require('../config/database');
const bookingEngine = require('./booking-engine');
const { notify } = require('./notifications');

function startScheduler() {
  console.log('[Scheduler] Starting cron jobs...');

  // Generate class instances for the next 14 days (daily at midnight)
  cron.schedule('0 0 * * *', async () => {
    console.log('[Scheduler] Generating class instances...');
    try {
      const today = new Date();
      const endDate = new Date(today);
      endDate.setDate(endDate.getDate() + 14);

      // Get all active recurring schedules
      const schedules = await db.query(`
        SELECT sch.*, c.max_capacity, c.credit_cost as class_credit_cost,
               s.credit_cost as studio_credit_cost, c.studio_id
        FROM schedules sch
        JOIN classes c ON sch.class_id = c.id
        JOIN studios s ON c.studio_id = s.id
        WHERE sch.is_recurring = true AND sch.is_cancelled = false
        AND c.is_active = true AND s.is_active = true
      `);

      let created = 0;
      for (const sch of schedules.rows) {
        const current = new Date(today);
        while (current <= endDate) {
          if (current.getDay() === sch.day_of_week) {
            const dateStr = current.toISOString().split('T')[0];
            const capacity = sch.override_capacity || sch.max_capacity;
            const creditCost = sch.override_credit_cost || sch.class_credit_cost || sch.studio_credit_cost;

            try {
              await db.query(
                `INSERT INTO class_instances (schedule_id, class_id, studio_id, date, start_time, end_time, capacity, credit_cost)
                 VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
                 ON CONFLICT (schedule_id, date) DO NOTHING`,
                [sch.id, sch.class_id, sch.studio_id, dateStr, sch.start_time, sch.end_time, capacity, creditCost]
              );
              created++;
            } catch (err) {
              // Skip duplicates
            }
          }
          current.setDate(current.getDate() + 1);
        }
      }
      console.log(`[Scheduler] Generated ${created} class instances`);
    } catch (err) {
      console.error('[Scheduler] Error generating class instances:', err.message);
    }
  });

  // Mark no-shows (every hour)
  cron.schedule('0 * * * *', async () => {
    try {
      // Find confirmed bookings where class ended 30+ minutes ago
      const result = await db.query(`
        SELECT b.id FROM bookings b
        JOIN class_instances ci ON b.class_instance_id = ci.id
        WHERE b.status = 'confirmed' AND b.checked_in_at IS NULL
        AND (ci.date < CURRENT_DATE OR
             (ci.date = CURRENT_DATE AND ci.end_time < (CURRENT_TIME - INTERVAL '30 minutes')))
      `);

      for (const row of result.rows) {
        try {
          await bookingEngine.markNoShow(row.id);
        } catch (err) {
          console.error(`[Scheduler] Error marking no-show for booking ${row.id}:`, err.message);
        }
      }

      if (result.rows.length > 0) {
        console.log(`[Scheduler] Marked ${result.rows.length} bookings as no-show`);
      }
    } catch (err) {
      console.error('[Scheduler] Error in no-show detection:', err.message);
    }
  });

  // Class reminders — 1 hour before (check every 15 minutes)
  cron.schedule('*/15 * * * *', async () => {
    try {
      const result = await db.query(`
        SELECT b.id, b.user_id, b.class_instance_id,
               ci.start_time, ci.date,
               c.name as class_name
        FROM bookings b
        JOIN class_instances ci ON b.class_instance_id = ci.id
        JOIN classes c ON ci.class_id = c.id
        WHERE b.status = 'confirmed' AND b.checked_in_at IS NULL
        AND ci.date = CURRENT_DATE
        AND ci.start_time BETWEEN (CURRENT_TIME + INTERVAL '45 minutes')
                               AND (CURRENT_TIME + INTERVAL '75 minutes')
      `);

      for (const booking of result.rows) {
        try {
          await notify.classReminder(booking.user_id, {
            id: booking.id,
            className: booking.class_name,
            startTime: booking.start_time,
            classInstanceId: booking.class_instance_id,
          });
        } catch (err) {
          console.error(`[Scheduler] Reminder error for booking ${booking.id}:`, err.message);
        }
      }

      if (result.rows.length > 0) {
        console.log(`[Scheduler] Sent ${result.rows.length} class reminders`);
      }
    } catch (err) {
      console.error('[Scheduler] Error sending class reminders:', err.message);
    }
  });

  // Mark completed class instances (every 30 minutes)
  cron.schedule('*/30 * * * *', async () => {
    try {
      await db.query(`
        UPDATE class_instances SET status = 'completed'
        WHERE status IN ('scheduled', 'in_progress')
        AND (date < CURRENT_DATE OR
             (date = CURRENT_DATE AND end_time < CURRENT_TIME))
      `);
    } catch (err) {
      console.error('[Scheduler] Error completing class instances:', err.message);
    }
  });

  console.log('[Scheduler] Cron jobs started');
}

// Generate instances on demand (for initial setup or manual trigger)
async function generateInstancesNow() {
  const today = new Date();
  const endDate = new Date(today);
  endDate.setDate(endDate.getDate() + 14);

  const schedules = await db.query(`
    SELECT sch.*, c.max_capacity, c.credit_cost as class_credit_cost,
           s.credit_cost as studio_credit_cost, c.studio_id
    FROM schedules sch
    JOIN classes c ON sch.class_id = c.id
    JOIN studios s ON c.studio_id = s.id
    WHERE sch.is_recurring = true AND sch.is_cancelled = false
    AND c.is_active = true AND s.is_active = true
  `);

  let created = 0;
  for (const sch of schedules.rows) {
    const current = new Date(today);
    while (current <= endDate) {
      if (current.getDay() === sch.day_of_week) {
        const dateStr = current.toISOString().split('T')[0];
        const capacity = sch.override_capacity || sch.max_capacity;
        const creditCost = sch.override_credit_cost || sch.class_credit_cost || sch.studio_credit_cost;

        try {
          await db.query(
            `INSERT INTO class_instances (schedule_id, class_id, studio_id, date, start_time, end_time, capacity, credit_cost)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
             ON CONFLICT (schedule_id, date) DO NOTHING`,
            [sch.id, sch.class_id, sch.studio_id, dateStr, sch.start_time, sch.end_time, capacity, creditCost]
          );
          created++;
        } catch (err) {
          // Skip duplicates
        }
      }
      current.setDate(current.getDate() + 1);
    }
  }
  return created;
}

module.exports = { startScheduler, generateInstancesNow };
