const { request, createTestUser, getAdminToken } = require('./setup');

describe('Auth', () => {
  describe('POST /api/auth/register', () => {
    it('creates user and returns tokens', async () => {
      const unique = `reg${Date.now()}`;
      const res = await request
        .post('/api/auth/register')
        .send({
          email: `${unique}@test.com`,
          password: 'testpass123',
          first_name: 'Test',
          last_name: 'User',
        });

      expect(res.status).toBe(201);
      expect(res.body.accessToken).toBeDefined();
      expect(res.body.refreshToken).toBeDefined();
      expect(res.body.user.email).toBe(`${unique}@test.com`);
      expect(res.body.user.role).toBe('user');
      expect(res.body.user.referral_code).toMatch(/^MOVA-/);
    });

    it('rejects duplicate email with 409', async () => {
      const unique = `dup${Date.now()}`;
      const email = `${unique}@test.com`;

      await request
        .post('/api/auth/register')
        .send({ email, password: 'testpass123', first_name: 'A', last_name: 'B' });

      const res = await request
        .post('/api/auth/register')
        .send({ email, password: 'testpass123', first_name: 'A', last_name: 'B' });

      expect(res.status).toBe(409);
      expect(res.body.error).toBeDefined();
    });

    it('rejects invalid email with 400', async () => {
      const res = await request
        .post('/api/auth/register')
        .send({ email: 'notanemail', password: 'testpass123', first_name: 'A', last_name: 'B' });

      expect(res.status).toBe(400);
    });
  });

  describe('POST /api/auth/login', () => {
    it('returns tokens for correct credentials', async () => {
      const res = await request
        .post('/api/auth/login')
        .send({ email: 'admin@mova.app', password: 'admin123' });

      expect(res.status).toBe(200);
      expect(res.body.accessToken).toBeDefined();
      expect(res.body.refreshToken).toBeDefined();
      expect(res.body.user.role).toBe('admin');
    });

    it('rejects wrong password with 401', async () => {
      const res = await request
        .post('/api/auth/login')
        .send({ email: 'admin@mova.app', password: 'wrongpassword' });

      expect(res.status).toBe(401);
      expect(res.body.error).toBeDefined();
    });
  });

  describe('POST /api/auth/refresh', () => {
    it('returns new tokens for valid refresh token', async () => {
      const loginRes = await request
        .post('/api/auth/login')
        .send({ email: 'admin@mova.app', password: 'admin123' });

      const res = await request
        .post('/api/auth/refresh')
        .send({ refreshToken: loginRes.body.refreshToken });

      expect(res.status).toBe(200);
      expect(res.body.accessToken).toBeDefined();
      expect(res.body.refreshToken).toBeDefined();
    });

    it('rejects invalid refresh token with 401', async () => {
      const res = await request
        .post('/api/auth/refresh')
        .send({ refreshToken: 'invalid-token-string' });

      expect(res.status).toBe(401);
    });
  });

  describe('GET /api/auth/me', () => {
    it('returns user with valid token', async () => {
      const loginRes = await request
        .post('/api/auth/login')
        .send({ email: 'admin@mova.app', password: 'admin123' });

      const res = await request
        .get('/api/auth/me')
        .set('Authorization', `Bearer ${loginRes.body.accessToken}`);

      expect(res.status).toBe(200);
      expect(res.body.user.email).toBe('admin@mova.app');
      expect(res.body.user.role).toBe('admin');
    });

    it('returns 401 without token', async () => {
      const res = await request.get('/api/auth/me');

      expect(res.status).toBe(401);
    });
  });
});
