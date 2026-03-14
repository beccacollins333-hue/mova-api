# Mova API — Terminal 2 Build Plan

## What This Is
The backend API for Mova, a credit-based fitness class booking marketplace (like ClassPass) targeting Luxembourg. Node.js + Express + PostgreSQL.

**API runs at:** http://localhost:3000
**Database:** postgresql://claudelab@localhost:5432/mova
**Admin:** admin@mova.app / admin123
**Test user:** test@mova.app / testpass123

## Current State: ALL PHASES COMPLETE (except Stripe — deferred)
- Full PostgreSQL schema (16 tables) with seed data
- All route files created and functional
- Credit engine (append-only ledger) working
- Booking engine with row-level locking working
- QR code generation working
- Scheduler (class instances, no-show detection) working
- Auth with JWT refresh rotation working
- 5 Luxembourg studios, 12 classes, 53 class instances seeded

## Remaining Phases

When told "next phase", execute the next incomplete phase below. Mark each phase DONE when finished.

### PHASE 2: STRIPE INTEGRATION
Status: DEFERRED — will circle back after everything else is done

### PHASE 3: PUSH NOTIFICATIONS
Status: COMPLETE

Add push notification support via Expo Push Notifications (free).

Tasks:
- Install expo-server-sdk: `npm install expo-server-sdk`
- Add push_token column to users table
- Create src/services/notifications.js:
  - registerPushToken(userId, token)
  - sendNotification(userId, title, body, data)
  - sendBulkNotifications(userIds, title, body, data)
- Create src/routes/notifications.js:
  - POST /api/notifications/register-token — save expo push token
  - GET /api/notifications — user's notification history
  - PUT /api/notifications/:id/read — mark as read
  - POST /api/notifications/send (admin) — send to user/all
- Add notification triggers to booking engine:
  - Booking confirmed
  - Booking cancelled
  - Class reminder (1hr before) — add to scheduler
  - No-show notification
  - Credit low warning (below 10 credits)
  - Subscription renewal reminder (3 days before)
- Mount at /api/notifications in index.js

### PHASE 4: API HARDENING
Status: COMPLETE

Production-readiness improvements.

Tasks:
- Input validation: Add zod schemas to ALL route handlers (studios, classes, bookings, credits, subscriptions, promos, admin)
- Pagination: Ensure ALL list endpoints support ?limit=&offset= with sensible defaults (20)
- Sorting: Add ?sort_by=&sort_order= to list endpoints
- Search: Add ?q= text search to users, studios, classes endpoints
- Response format: Ensure consistent { data, meta: { total, limit, offset } } format for lists
- Error codes: Ensure all errors return { error: string, code?: string } consistently
- Add request ID middleware (uuid per request, included in error responses)
- Add compression middleware: `npm install compression`
- Add CORS configuration for production domains
- Security: Verify all admin routes check role, all studio routes check ownership
- Add API versioning prefix consideration (keep /api/ for now, document v2 path)

### PHASE 5: MISSING FEATURES
Status: PARTIAL — Waitlist system complete. Reviews, instructor profiles, amenities still TODO.

Features that exist in the original Mova but aren't built yet.

Tasks:
- Waitlist system: When class is full, users can join waitlist. Auto-book + notify when spot opens (cancel/no-show).
  - Add waitlist table (user_id, class_instance_id, position, status, created_at)
  - Add to booking engine: joinWaitlist(), promoteFromWaitlist()
  - Trigger on cancellation: check waitlist, auto-book first person, send notification
- Studio ratings/reviews:
  - Add reviews table (user_id, studio_id, booking_id, rating 1-5, comment, created_at)
  - Only allow review after completed booking
  - GET /api/studios/:id/reviews, POST /api/studios/:id/reviews
  - Add avg_rating computed field to studio queries
- Class tags/filters: Ensure categories, difficulty_level, duration filters all work on /api/classes/upcoming
- Instructor profiles: Add instructor_bio, instructor_photo to classes table
- Studio amenities: Add amenities JSONB array to studios (parking, showers, lockers, wifi, etc.)
- User preferences: Add preferred_categories, preferred_times to user profile for personalized home feed

### PHASE 6: TESTING
Status: COMPLETE

Tasks:
- Create test/ directory with integration tests using jest + supertest
- Test auth flow (register, login, refresh, logout)
- Test booking flow (book, cancel, check-in, no-show)
- Test credit engine (allocate, deduct, refund, fees, rollover)
- Test subscription lifecycle (subscribe, change plan, cancel)
- Test promo code redemption
- Test referral system
- Test admin endpoints (role required)
- Test studio owner endpoints (ownership required)
- Test edge cases: double booking, overbooking, expired credits, invalid QR
- Add npm test script to package.json

### PHASE 7: DEPLOYMENT PREP
Status: COMPLETE

Tasks:
- Create Dockerfile for API
- Create docker-compose.yml (api + postgres)
- Add database migration system (simple numbered SQL files in src/db/migrations/)
- Environment variable documentation (.env.example with all required vars)
- Add health check with database connectivity test
- Add graceful shutdown handling
- Configure production logging (JSON format)
- Add pm2 ecosystem config as alternative to Docker
- Document deployment steps in README.md

## Key Architecture Rules
- Credit ledger is APPEND-ONLY. Never update/delete ledger entries. Balance = SUM of ledger.
- Booking engine uses SELECT FOR UPDATE to prevent race conditions.
- All monetary values in EUR (cents for Stripe, whole numbers for credits).
- JWT access tokens: 15 min. Refresh tokens: 30 days. Rotation on refresh.
- QR codes contain booking ID + random token, verified server-side.
