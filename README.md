# Mova API

Credit-based fitness class booking marketplace API for Luxembourg. Built with Node.js, Express, and PostgreSQL.

## Quick Start (Local Development)

```bash
# 1. Install dependencies
npm install

# 2. Configure environment
cp .env.example .env
# Edit .env with your database credentials and JWT secrets

# 3. Set up database
createdb mova
npm run db:setup    # Create schema + seed data
npm run db:migrate  # Apply migrations

# 4. Start server
npm run dev         # Development with auto-reload (nodemon)
npm start           # Production mode
```

API runs at http://localhost:3000. Health check: http://localhost:3000/api/health

## Docker Deployment

```bash
# 1. Configure environment
cp .env.example .env
# Set JWT_SECRET, JWT_REFRESH_SECRET, POSTGRES_PASSWORD

# 2. Start services
docker compose up -d

# 3. Run migrations
docker compose exec api node src/db/migrations/migrate.js

# 4. Seed data (first time only)
docker compose exec api node src/db/setup.js
```

## PM2 Deployment

```bash
# Install PM2 globally
npm install -g pm2

# Start in production mode (cluster)
pm2 start ecosystem.config.js --env production

# Monitor
pm2 monit
pm2 logs mova-api

# Restart / Stop
pm2 restart mova-api
pm2 stop mova-api
```

## Database Migrations

Migrations live in `src/db/migrations/` as numbered SQL files. The migration runner tracks applied migrations in a `_migrations` table.

```bash
npm run db:migrate           # Apply pending migrations
npm run db:setup             # Full schema + seed (dev only)
npm run db:reset             # Drop and recreate (dev only)
```

To add a new migration, create `src/db/migrations/NNN_description.sql`.

## Testing

Tests require a running API server on port 3000 with `NODE_ENV=test` (disables rate limiting).

```bash
# Terminal 1: Start API in test mode
NODE_ENV=test npm start

# Terminal 2: Run tests
npm test                     # All tests (83 tests across 10 suites)
npx jest test/auth.test.js   # Single suite
npx jest --verbose           # Verbose output
```

## API Endpoints

### Auth
| Method | Path | Auth | Description |
|--------|------|------|-------------|
| POST | /api/auth/register | - | Register new user |
| POST | /api/auth/login | - | Login, returns JWT tokens |
| POST | /api/auth/refresh | - | Refresh access token |
| GET | /api/auth/me | User | Current user profile |

### Studios
| Method | Path | Auth | Description |
|--------|------|------|-------------|
| GET | /api/studios | - | List studios (search, category, geo filters) |
| GET | /api/studios/amenities | - | Standard amenities list |
| GET | /api/studios/:slug | - | Studio detail with classes |
| POST | /api/studios/:id/favorite | User | Toggle favorite |
| GET | /api/studios/:id/schedule | - | Class schedule |

### Classes
| Method | Path | Auth | Description |
|--------|------|------|-------------|
| GET | /api/classes/upcoming | - | Browse upcoming classes |
| GET | /api/classes/categories | - | List categories |
| GET | /api/classes/recommended | User | Personalized recommendations |

### Bookings
| Method | Path | Auth | Description |
|--------|------|------|-------------|
| POST | /api/bookings | User | Book a class |
| GET | /api/bookings | User | User's bookings |
| DELETE | /api/bookings/:id | User | Cancel booking |
| POST | /api/bookings/:id/check-in | - | QR code check-in |

### Credits
| Method | Path | Auth | Description |
|--------|------|------|-------------|
| GET | /api/credits/balance | User | Current balance |
| GET | /api/credits/history | User | Ledger history |

### Subscriptions
| Method | Path | Auth | Description |
|--------|------|------|-------------|
| GET | /api/subscriptions/plans | - | List all plans |
| POST | /api/subscriptions | User | Subscribe to plan |
| GET | /api/subscriptions/current | User | Active subscription |
| POST | /api/subscriptions/cancel | User | Cancel subscription |

### Reviews
| Method | Path | Auth | Description |
|--------|------|------|-------------|
| GET | /api/reviews/studios/:id | - | Studio reviews + stats |
| POST | /api/reviews/studios/:id | User | Create review |
| PUT | /api/reviews/:id | User | Edit own review |
| DELETE | /api/reviews/:id | User | Delete own review |
| GET | /api/reviews/mine | User | User's reviews |

### Admin
| Method | Path | Auth | Description |
|--------|------|------|-------------|
| GET | /api/admin/dashboard | Admin | Platform stats |
| GET | /api/admin/users | Admin | User management |
| PUT | /api/admin/users/:id | Admin | Change user role |
| POST | /api/admin/users/:id/adjust-credits | Admin | Adjust credits |
| GET | /api/admin/bookings | Admin | All bookings |
| GET | /api/admin/revenue | Admin | Revenue analytics |
| GET | /api/admin/health | Admin | System health |

### Studio Dashboard
| Method | Path | Auth | Description |
|--------|------|------|-------------|
| GET | /api/studio-dashboard/my-studio | Owner | Owner's studio |
| GET | /api/studio-dashboard/today | Owner | Today's bookings |
| GET | /api/studio-dashboard/revenue | Owner | Revenue summary |

## Architecture

- **Credit ledger**: Append-only. Balance = SUM of all entries. Never update/delete.
- **Booking engine**: Row-level locking (SELECT FOR UPDATE) prevents race conditions.
- **Auth**: JWT access tokens (15min) + refresh tokens (30 days) with rotation.
- **QR codes**: Booking ID + random token, verified server-side.
- **Currency**: EUR. Credits are whole numbers; Stripe amounts in cents.

## Environment Variables

See `.env.example` for all required variables.

| Variable | Required | Description |
|----------|----------|-------------|
| DATABASE_URL | Yes | PostgreSQL connection string |
| JWT_SECRET | Yes | Access token signing secret |
| JWT_REFRESH_SECRET | Yes | Refresh token signing secret |
| PORT | No | Server port (default: 3000) |
| NODE_ENV | No | development / production / test |
| FRONTEND_URL | No | CORS origin for mobile app |
| ADMIN_URL | No | CORS origin for admin dashboard |
