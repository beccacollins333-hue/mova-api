const { request, createTestUser, getAdminToken, getToken } = require('./setup');

describe('Admin', () => {
  let adminToken;

  beforeAll(async () => {
    adminToken = await getAdminToken();
  });

  describe('GET /api/admin/dashboard', () => {
    it('returns stats for admin', async () => {
      const res = await request
        .get('/api/admin/dashboard')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(typeof res.body.total_users).toBe('number');
      expect(typeof res.body.active_subscriptions).toBe('number');
      expect(typeof res.body.bookings_today).toBe('number');
      expect(typeof res.body.monthly_recurring_revenue_cents).toBe('number');
      expect(typeof res.body.active_studios).toBe('number');
    });

    it('rejects non-admin with 403', async () => {
      const user = await createTestUser('noadmin');
      const res = await request
        .get('/api/admin/dashboard')
        .set('Authorization', `Bearer ${user.accessToken}`);

      expect(res.status).toBe(403);
    });

    it('rejects no auth with 401', async () => {
      const res = await request.get('/api/admin/dashboard');
      expect(res.status).toBe(401);
    });
  });

  describe('GET /api/admin/users', () => {
    it('returns paginated user list', async () => {
      const res = await request
        .get('/api/admin/users?limit=5&offset=0')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(Array.isArray(res.body.users)).toBe(true);
      expect(res.body.users.length).toBeLessThanOrEqual(5);

      const user = res.body.users[0];
      expect(user.id).toBeDefined();
      expect(user.email).toBeDefined();
      expect(user.role).toBeDefined();
    });

    it('supports search', async () => {
      const res = await request
        .get('/api/admin/users?search=admin')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      const emails = res.body.users.map((u) => u.email);
      expect(emails.some((e) => e.includes('admin'))).toBe(true);
    });

    it('supports role filter', async () => {
      const res = await request
        .get('/api/admin/users?role=admin')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      res.body.users.forEach((u) => {
        expect(u.role).toBe('admin');
      });
    });
  });

  describe('PUT /api/admin/users/:id — change role', () => {
    it('changes user role', async () => {
      const user = await createTestUser('rolechange');

      const res = await request
        .put(`/api/admin/users/${user.user.id}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ role: 'studio_owner' });

      expect(res.status).toBe(200);
      expect(res.body.user.role).toBe('studio_owner');

      // Revert
      await request
        .put(`/api/admin/users/${user.user.id}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ role: 'user' });
    });
  });

  describe('POST /api/admin/users/:id/adjust-credits', () => {
    it('adjusts credits and returns new balance', async () => {
      const user = await createTestUser('adjcred');

      const res = await request
        .post(`/api/admin/users/${user.user.id}/adjust-credits`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ amount: 50, reason: 'Admin test adjustment' });

      expect(res.status).toBe(200);
      expect(res.body.new_balance).toBe(50);
      expect(res.body.message).toContain('Credits adjusted');
    });

    it('rejects without reason', async () => {
      const user = await createTestUser('adjnoreason');

      const res = await request
        .post(`/api/admin/users/${user.user.id}/adjust-credits`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ amount: 10 });

      expect(res.status).toBe(400);
    });
  });

  describe('Admin booking actions', () => {
    it('GET /api/admin/bookings/stats returns counts', async () => {
      const res = await request
        .get('/api/admin/bookings/stats')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.total).toBeDefined();
      expect(res.body.confirmed).toBeDefined();
      expect(res.body.completed).toBeDefined();
    });

    it('GET /api/admin/bookings returns booking list', async () => {
      const res = await request
        .get('/api/admin/bookings?limit=5')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(Array.isArray(res.body.bookings)).toBe(true);
    });
  });

  describe('Admin analytics endpoints', () => {
    it('GET /api/admin/revenue returns data', async () => {
      const res = await request
        .get('/api/admin/revenue')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(Array.isArray(res.body.monthly_revenue)).toBe(true);
      expect(Array.isArray(res.body.revenue_by_plan)).toBe(true);
    });

    it('GET /api/admin/users/growth returns data', async () => {
      const res = await request
        .get('/api/admin/users/growth')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(Array.isArray(res.body.growth)).toBe(true);
    });

    it('GET /api/admin/categories returns data', async () => {
      const res = await request
        .get('/api/admin/categories')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(Array.isArray(res.body.categories)).toBe(true);
    });

    it('GET /api/admin/studios/top returns data', async () => {
      const res = await request
        .get('/api/admin/studios/top')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(Array.isArray(res.body.studios)).toBe(true);
    });

    it('GET /api/admin/health returns status', async () => {
      const res = await request
        .get('/api/admin/health')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.status).toBe('healthy');
      expect(typeof res.body.db_latency_ms).toBe('number');
    });
  });

  describe('Admin subscription management', () => {
    it('GET /api/admin/subscriptions returns list', async () => {
      const res = await request
        .get('/api/admin/subscriptions')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(Array.isArray(res.body.subscriptions)).toBe(true);
      expect(typeof res.body.total).toBe('number');
    });
  });
});
