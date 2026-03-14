require('dotenv').config();
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
const compression = require('compression');
const rateLimit = require('express-rate-limit');
const requestId = require('./middleware/request-id');
const errorHandler = require('./middleware/error-handler');
const { pool } = require('./config/database');
const { startScheduler, generateInstancesNow } = require('./services/scheduler');

const app = express();
const PORT = process.env.PORT || 3000;

// Production JSON logging middleware
if (process.env.NODE_ENV === 'production') {
  app.use((req, res, next) => {
    const start = Date.now();
    res.on('finish', () => {
      const log = {
        timestamp: new Date().toISOString(),
        request_id: req.id,
        method: req.method,
        path: req.originalUrl,
        status: res.statusCode,
        duration_ms: Date.now() - start,
        ip: req.ip,
      };
      process.stdout.write(JSON.stringify(log) + '\n');
    });
    next();
  });
}

// Middleware
app.use(requestId);
app.use(compression());
app.use(helmet());
app.use(cors({
  origin: process.env.NODE_ENV === 'production'
    ? [process.env.FRONTEND_URL, process.env.STUDIO_URL, process.env.ADMIN_URL].filter(Boolean)
    : '*',
  credentials: true,
}));
app.use(express.json({ limit: '10mb' }));

// Use morgan only in non-production (production uses JSON logger above)
if (process.env.NODE_ENV !== 'production') {
  app.use(morgan('dev'));
}

// Rate limiting (disabled in test environment)
if (process.env.NODE_ENV !== 'test') {
  const limiter = rateLimit({
    windowMs: 15 * 60 * 1000, // 15 minutes
    max: 1000, // generous for dev — tighten in production
    standardHeaders: true,
    legacyHeaders: false,
  });
  app.use('/api/', limiter);

  // Auth rate limiting (stricter)
  const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 100, // generous for dev — tighten in production
  });
  app.use('/api/auth/login', authLimiter);
  app.use('/api/auth/register', authLimiter);
}

// Health check with database connectivity test
app.get('/api/health', async (req, res) => {
  try {
    const result = await pool.query('SELECT NOW()');
    res.json({
      status: 'ok',
      timestamp: new Date().toISOString(),
      version: '1.0.0',
      database: 'connected',
      db_time: result.rows[0].now,
    });
  } catch (err) {
    res.status(503).json({
      status: 'unhealthy',
      timestamp: new Date().toISOString(),
      version: '1.0.0',
      database: 'disconnected',
      error: err.message,
    });
  }
});

// Routes
const routes = [
  ['/api/auth', './routes/auth'],
  ['/api/users', './routes/users'],
  ['/api/studios', './routes/studios'],
  ['/api/classes', './routes/classes'],
  ['/api/bookings', './routes/bookings'],
  ['/api/credits', './routes/credits'],
  ['/api/subscriptions', './routes/subscriptions'],
  ['/api/referrals', './routes/referrals'],
  ['/api/promos', './routes/promos'],
  ['/api/reviews', './routes/reviews'],
  ['/api/admin', './routes/admin'],
  ['/api/notifications', './routes/notifications'],
  ['/api/studio-dashboard', './routes/studio-dashboard'],
];

routes.forEach(([path, mod]) => app.use(path, require(mod)));

// Generate class instances endpoint (admin/manual trigger)
app.post('/api/admin/generate-instances', async (req, res, next) => {
  try {
    const jwt = require('jsonwebtoken');
    const db = require('./config/database');
    const header = req.headers.authorization;
    if (!header) return res.status(401).json({ error: 'Auth required' });
    const token = header.split(' ')[1];
    const payload = jwt.verify(token, process.env.JWT_SECRET);
    const user = await db.query('SELECT role FROM users WHERE id = $1', [payload.userId]);
    if (user.rows[0]?.role !== 'admin') return res.status(403).json({ error: 'Admin only' });

    const created = await generateInstancesNow();
    res.json({ message: `Generated ${created} class instances` });
  } catch (err) {
    next(err);
  }
});

// 404 handler
app.use((req, res) => {
  res.status(404).json({ error: 'Endpoint not found' });
});

// Error handler
app.use(errorHandler);

// Start server
const server = app.listen(PORT, () => {
  console.log(`\n  Mova API v1.0.0`);
  console.log(`  URL:         http://localhost:${PORT}`);
  console.log(`  Health:      http://localhost:${PORT}/api/health`);
  console.log(`  Environment: ${process.env.NODE_ENV || 'development'}`);
  console.log(`  Routes:      ${routes.map(([p]) => p).join(', ')}`);
  console.log(`  CORS:        ${process.env.NODE_ENV === 'production' ? 'restricted' : 'open'}\n`);

  // Start background scheduler
  if (process.env.NODE_ENV !== 'test') {
    startScheduler();
  }
});

// Graceful shutdown
function shutdown(signal) {
  console.log(`\n  ${signal} received — shutting down gracefully...`);
  server.close(async () => {
    console.log('  HTTP server closed');
    try {
      await pool.end();
      console.log('  Database pool closed');
    } catch (err) {
      console.error('  Error closing DB pool:', err.message);
    }
    process.exit(0);
  });

  // Force exit after 10s if graceful shutdown stalls
  setTimeout(() => {
    console.error('  Forced shutdown after timeout');
    process.exit(1);
  }, 10000);
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));

// Unhandled errors
process.on('unhandledRejection', (reason, promise) => {
  console.error('Unhandled Rejection:', reason);
});

process.on('uncaughtException', (err) => {
  console.error('Uncaught Exception:', err);
  shutdown('uncaughtException');
});

module.exports = app;
