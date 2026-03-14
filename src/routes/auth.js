const express = require('express');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const { z } = require('zod');
const db = require('../config/database');
const { authenticate } = require('../middleware/auth');

const router = express.Router();

const registerSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8),
  first_name: z.string().min(1).max(100),
  last_name: z.string().min(1).max(100),
  phone: z.string().optional(),
  referral_code: z.string().optional(),
});

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string(),
});

function generateReferralCode() {
  return 'MOVA-' + crypto.randomBytes(4).toString('hex').toUpperCase();
}

function generateTokens(userId) {
  const accessToken = jwt.sign(
    { userId },
    process.env.JWT_SECRET,
    { expiresIn: '15m' }
  );
  const refreshToken = jwt.sign(
    { userId, type: 'refresh' },
    process.env.JWT_REFRESH_SECRET,
    { expiresIn: '30d' }
  );
  return { accessToken, refreshToken };
}

// POST /auth/register
router.post('/register', async (req, res, next) => {
  try {
    const data = registerSchema.parse(req.body);
    const passwordHash = await bcrypt.hash(data.password, 12);
    const referralCode = generateReferralCode();

    let referredBy = null;
    if (data.referral_code) {
      const referrer = await db.query(
        'SELECT id FROM users WHERE referral_code = $1',
        [data.referral_code]
      );
      if (referrer.rows.length > 0) {
        referredBy = referrer.rows[0].id;
      }
    }

    const result = await db.query(
      `INSERT INTO users (email, password_hash, first_name, last_name, phone, referral_code, referred_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING id, email, first_name, last_name, role, referral_code, created_at`,
      [data.email, passwordHash, data.first_name, data.last_name, data.phone || null, referralCode, referredBy]
    );

    const user = result.rows[0];
    const { accessToken, refreshToken } = generateTokens(user.id);

    // Store refresh token
    const refreshHash = await bcrypt.hash(refreshToken, 10);
    await db.query(
      'INSERT INTO refresh_tokens (user_id, token_hash, expires_at) VALUES ($1, $2, NOW() + INTERVAL \'30 days\')',
      [user.id, refreshHash]
    );

    // Create referral reward if applicable
    if (referredBy) {
      await db.query(
        'INSERT INTO referral_rewards (referrer_id, referred_id, reward_credits) VALUES ($1, $2, 10)',
        [referredBy, user.id]
      );
    }

    res.status(201).json({
      user: {
        id: user.id,
        email: user.email,
        first_name: user.first_name,
        last_name: user.last_name,
        role: user.role,
        referral_code: user.referral_code,
      },
      accessToken,
      refreshToken,
    });
  } catch (err) {
    if (err instanceof z.ZodError) {
      return res.status(400).json({ error: 'Validation failed', details: err.errors });
    }
    if (err.code === '23505') {
      return res.status(409).json({ error: 'Email or phone already registered' });
    }
    next(err);
  }
});

// POST /auth/login
router.post('/login', async (req, res, next) => {
  try {
    const data = loginSchema.parse(req.body);

    const result = await db.query(
      'SELECT id, email, password_hash, first_name, last_name, role, is_active, avatar_url FROM users WHERE email = $1',
      [data.email]
    );

    if (result.rows.length === 0) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }

    const user = result.rows[0];
    if (!user.is_active) {
      return res.status(401).json({ error: 'Account is deactivated' });
    }

    const validPassword = await bcrypt.compare(data.password, user.password_hash);
    if (!validPassword) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }

    const { accessToken, refreshToken } = generateTokens(user.id);

    // Store refresh token
    const refreshHash = await bcrypt.hash(refreshToken, 10);
    await db.query(
      'INSERT INTO refresh_tokens (user_id, token_hash, expires_at) VALUES ($1, $2, NOW() + INTERVAL \'30 days\')',
      [user.id, refreshHash]
    );

    res.json({
      user: {
        id: user.id,
        email: user.email,
        first_name: user.first_name,
        last_name: user.last_name,
        role: user.role,
        avatar_url: user.avatar_url,
      },
      accessToken,
      refreshToken,
    });
  } catch (err) {
    if (err instanceof z.ZodError) {
      return res.status(400).json({ error: 'Validation failed', details: err.errors });
    }
    next(err);
  }
});

// POST /auth/refresh
router.post('/refresh', async (req, res, next) => {
  try {
    const { refreshToken } = req.body;
    if (!refreshToken) {
      return res.status(400).json({ error: 'Refresh token required' });
    }

    let payload;
    try {
      payload = jwt.verify(refreshToken, process.env.JWT_REFRESH_SECRET);
    } catch (err) {
      return res.status(401).json({ error: 'Invalid refresh token' });
    }

    // Find and validate stored token
    const tokens = await db.query(
      'SELECT id, token_hash FROM refresh_tokens WHERE user_id = $1 AND revoked = false AND expires_at > NOW() ORDER BY created_at DESC LIMIT 10',
      [payload.userId]
    );

    let validToken = null;
    for (const t of tokens.rows) {
      const match = await bcrypt.compare(refreshToken, t.token_hash);
      if (match) {
        validToken = t;
        break;
      }
    }

    if (!validToken) {
      return res.status(401).json({ error: 'Refresh token not found or revoked' });
    }

    // Revoke old token
    await db.query('UPDATE refresh_tokens SET revoked = true WHERE id = $1', [validToken.id]);

    // Issue new tokens
    const newTokens = generateTokens(payload.userId);
    const newRefreshHash = await bcrypt.hash(newTokens.refreshToken, 10);
    await db.query(
      'INSERT INTO refresh_tokens (user_id, token_hash, expires_at) VALUES ($1, $2, NOW() + INTERVAL \'30 days\')',
      [payload.userId, newRefreshHash]
    );

    res.json({
      accessToken: newTokens.accessToken,
      refreshToken: newTokens.refreshToken,
    });
  } catch (err) {
    next(err);
  }
});

// POST /auth/logout
router.post('/logout', authenticate, async (req, res, next) => {
  try {
    // Revoke all refresh tokens for this user
    await db.query(
      'UPDATE refresh_tokens SET revoked = true WHERE user_id = $1',
      [req.user.id]
    );
    res.json({ message: 'Logged out successfully' });
  } catch (err) {
    next(err);
  }
});

// POST /auth/forgot-password
router.post('/forgot-password', async (req, res, next) => {
  try {
    const { email } = req.body;
    if (!email) return res.status(400).json({ error: 'Email required' });

    const result = await db.query('SELECT id FROM users WHERE email = $1', [email]);
    // Always return success to prevent email enumeration
    if (result.rows.length === 0) {
      return res.json({ message: 'If that email exists, a reset link has been sent' });
    }

    const token = crypto.randomBytes(32).toString('hex');
    const tokenHash = await bcrypt.hash(token, 10);

    await db.query(
      'INSERT INTO password_reset_tokens (user_id, token_hash, expires_at) VALUES ($1, $2, NOW() + INTERVAL \'1 hour\')',
      [result.rows[0].id, tokenHash]
    );

    // TODO: Send email with reset link containing token
    console.log(`Password reset token for ${email}: ${token}`);

    res.json({ message: 'If that email exists, a reset link has been sent' });
  } catch (err) {
    next(err);
  }
});

// POST /auth/reset-password
router.post('/reset-password', async (req, res, next) => {
  try {
    const { token, password } = req.body;
    if (!token || !password) {
      return res.status(400).json({ error: 'Token and new password required' });
    }
    if (password.length < 8) {
      return res.status(400).json({ error: 'Password must be at least 8 characters' });
    }

    // Find valid reset tokens
    const tokens = await db.query(
      'SELECT id, user_id, token_hash FROM password_reset_tokens WHERE used = false AND expires_at > NOW() ORDER BY created_at DESC LIMIT 20'
    );

    let validToken = null;
    for (const t of tokens.rows) {
      const match = await bcrypt.compare(token, t.token_hash);
      if (match) {
        validToken = t;
        break;
      }
    }

    if (!validToken) {
      return res.status(400).json({ error: 'Invalid or expired reset token' });
    }

    const passwordHash = await bcrypt.hash(password, 12);

    await db.query('UPDATE users SET password_hash = $1 WHERE id = $2', [passwordHash, validToken.user_id]);
    await db.query('UPDATE password_reset_tokens SET used = true WHERE id = $1', [validToken.id]);
    // Revoke all refresh tokens (force re-login)
    await db.query('UPDATE refresh_tokens SET revoked = true WHERE user_id = $1', [validToken.user_id]);

    res.json({ message: 'Password reset successfully' });
  } catch (err) {
    next(err);
  }
});

// GET /auth/me
router.get('/me', authenticate, async (req, res, next) => {
  try {
    const result = await db.query(
      `SELECT id, email, phone, first_name, last_name, date_of_birth, avatar_url, role,
              referral_code, preferences, created_at
       FROM users WHERE id = $1`,
      [req.user.id]
    );
    res.json({ user: result.rows[0] });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
