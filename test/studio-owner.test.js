const { request, createTestUser, getAdminToken } = require('./setup');

describe('Studio Owner Endpoints', () => {
  let ownerToken;
  let studioId;

  beforeAll(async () => {
    // Create a studio_owner user and assign a studio
    const owner = await createTestUser('owner');
    const adminToken = await getAdminToken();

    // Change role to studio_owner
    await request
      .put(`/api/admin/users/${owner.user.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ role: 'studio_owner' });

    // Create a studio owned by this user
    const slug = `test-studio-${Date.now()}`;
    const studioRes = await request
      .post('/api/studios')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'E2E Owner Studio',
        slug,
        description: 'Test studio for owner tests',
        address: '1 Test Street',
        latitude: 49.8863,
        longitude: -119.4966,
        categories: ['yoga'],
        amenities: ['wifi'],
        credit_cost: 5,
        owner_id: owner.user.id,
      });

    studioId = studioRes.body.studio.id;

    // Re-login to get token with updated role
    const loginRes = await request
      .post('/api/auth/login')
      .send({ email: owner.user.email, password: 'testpass123' });

    ownerToken = loginRes.body.accessToken;
  });

  describe('GET /api/studio-dashboard/my-studio', () => {
    it('returns owner studio', async () => {
      const res = await request
        .get('/api/studio-dashboard/my-studio')
        .set('Authorization', `Bearer ${ownerToken}`);

      expect(res.status).toBe(200);
      expect(res.body.studio).toBeDefined();
      expect(res.body.studio.name).toBe('E2E Owner Studio');
    });
  });

  describe('GET /api/studio-dashboard/today', () => {
    it('returns today bookings', async () => {
      const res = await request
        .get('/api/studio-dashboard/today')
        .set('Authorization', `Bearer ${ownerToken}`);

      expect(res.status).toBe(200);
      expect(res.body.date).toBeDefined();
      expect(Array.isArray(res.body.bookings)).toBe(true);
      expect(res.body.stats).toBeDefined();
    });
  });

  describe('GET /api/studio-dashboard/bookings', () => {
    it('returns studio bookings', async () => {
      const res = await request
        .get('/api/studio-dashboard/bookings')
        .set('Authorization', `Bearer ${ownerToken}`);

      expect(res.status).toBe(200);
      expect(Array.isArray(res.body.bookings)).toBe(true);
    });
  });

  describe('GET /api/studio-dashboard/revenue', () => {
    it('returns revenue data', async () => {
      const res = await request
        .get('/api/studio-dashboard/revenue')
        .set('Authorization', `Bearer ${ownerToken}`);

      expect(res.status).toBe(200);
      expect(Array.isArray(res.body.monthly)).toBe(true);
      expect(Array.isArray(res.body.payouts)).toBe(true);
    });
  });

  describe('GET /api/studio-dashboard/revenue-stats', () => {
    it('returns enhanced revenue analytics', async () => {
      const res = await request
        .get('/api/studio-dashboard/revenue-stats')
        .set('Authorization', `Bearer ${ownerToken}`);

      expect(res.status).toBe(200);
      expect(Array.isArray(res.body.class_performance)).toBe(true);
      expect(Array.isArray(res.body.time_slots)).toBe(true);
      expect(res.body.summary).toBeDefined();
    });
  });

  describe('GET /api/studio-dashboard/classes', () => {
    it('returns studio classes', async () => {
      const res = await request
        .get('/api/studio-dashboard/classes')
        .set('Authorization', `Bearer ${ownerToken}`);

      expect(res.status).toBe(200);
      expect(Array.isArray(res.body.classes)).toBe(true);
    });
  });

  describe('Access control', () => {
    it('rejects regular user', async () => {
      const user = await createTestUser('noowner');

      const res = await request
        .get('/api/studio-dashboard/my-studio')
        .set('Authorization', `Bearer ${user.accessToken}`);

      expect(res.status).toBe(403);
    });

    it('rejects no auth', async () => {
      const res = await request.get('/api/studio-dashboard/my-studio');
      expect(res.status).toBe(401);
    });
  });
});
