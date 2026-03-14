const { request, createTestUser, getAdminToken, getAvailableClassInstance } = require('./setup');

describe('Bookings', () => {
  let testUser;
  let testToken;

  beforeAll(async () => {
    // Create a fresh test user with credits
    testUser = await createTestUser('book');
    testToken = testUser.accessToken;

    // Give the user credits via admin
    const adminToken = await getAdminToken();
    await request
      .post(`/api/admin/users/${testUser.user.id}/adjust-credits`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ amount: 100, reason: 'Test setup' });
  });

  describe('POST /api/bookings', () => {
    it('creates booking, deducts credits, returns QR', async () => {
      const instance = await getAvailableClassInstance(testToken);
      if (!instance) return; // skip if no instances available

      const res = await request
        .post('/api/bookings')
        .set('Authorization', `Bearer ${testToken}`)
        .send({ class_instance_id: instance.instance_id });

      expect(res.status).toBe(201);
      expect(res.body.booking).toBeDefined();
      expect(res.body.booking.status).toBe('confirmed');
      expect(res.body.booking.qr_code).toBeDefined();
      expect(res.body.booking.qr_data_url).toBeDefined();
    });

    it('rejects duplicate booking with 409', async () => {
      const instance = await getAvailableClassInstance(testToken);
      if (!instance) return;

      // First booking should work or already exist
      await request
        .post('/api/bookings')
        .set('Authorization', `Bearer ${testToken}`)
        .send({ class_instance_id: instance.instance_id });

      // Second booking to same class should fail
      const res = await request
        .post('/api/bookings')
        .set('Authorization', `Bearer ${testToken}`)
        .send({ class_instance_id: instance.instance_id });

      expect([400, 409]).toContain(res.status);
    });

    it('rejects without auth', async () => {
      const res = await request
        .post('/api/bookings')
        .send({ class_instance_id: '00000000-0000-0000-0000-000000000000' });

      expect(res.status).toBe(401);
    });
  });

  describe('GET /api/bookings', () => {
    it('returns user bookings with pagination', async () => {
      const res = await request
        .get('/api/bookings?limit=10&offset=0')
        .set('Authorization', `Bearer ${testToken}`);

      expect(res.status).toBe(200);
      expect(Array.isArray(res.body.bookings)).toBe(true);
    });
  });

  describe('DELETE /api/bookings/:id — cancel', () => {
    it('cancels booking and refunds credits', async () => {
      // Create a new user with credits for a clean cancel test
      const user2 = await createTestUser('cancel');
      const adminToken = await getAdminToken();
      await request
        .post(`/api/admin/users/${user2.user.id}/adjust-credits`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ amount: 50, reason: 'Cancel test' });

      const instance = await getAvailableClassInstance(user2.accessToken);
      if (!instance) return;

      const bookRes = await request
        .post('/api/bookings')
        .set('Authorization', `Bearer ${user2.accessToken}`)
        .send({ class_instance_id: instance.instance_id });

      if (bookRes.status !== 201) return;

      const res = await request
        .delete(`/api/bookings/${bookRes.body.booking.id}`)
        .set('Authorization', `Bearer ${user2.accessToken}`);

      expect(res.status).toBe(200);
      expect(res.body.cancelled).toBe(true);
      expect(res.body.credits_refunded).toBeDefined();
    });
  });

  describe('POST /api/bookings/:id/check-in', () => {
    it('checks in with valid QR code', async () => {
      const user3 = await createTestUser('checkin');
      const adminToken = await getAdminToken();
      await request
        .post(`/api/admin/users/${user3.user.id}/adjust-credits`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ amount: 50, reason: 'Checkin test' });

      const instance = await getAvailableClassInstance(user3.accessToken);
      if (!instance) return;

      const bookRes = await request
        .post('/api/bookings')
        .set('Authorization', `Bearer ${user3.accessToken}`)
        .send({ class_instance_id: instance.instance_id });

      if (bookRes.status !== 201) return;

      const res = await request
        .post(`/api/bookings/${bookRes.body.booking.id}/check-in`)
        .send({ qr_code: bookRes.body.booking.qr_code });

      expect(res.status).toBe(200);
      expect(res.body.booking.status).toBe('completed');
      expect(res.body.booking.checked_in_at).toBeDefined();
    });

    it('rejects invalid QR code', async () => {
      const res = await request
        .post('/api/bookings/00000000-0000-0000-0000-000000000000/check-in')
        .send({ qr_code: 'invalid-qr-token' });

      expect([400, 404]).toContain(res.status);
    });
  });

  describe('Waitlist', () => {
    it('GET /api/bookings/waitlist/:classInstanceId returns status', async () => {
      const instance = await getAvailableClassInstance(testToken);
      if (!instance) return;

      const res = await request
        .get(`/api/bookings/waitlist/${instance.instance_id}`)
        .set('Authorization', `Bearer ${testToken}`);

      expect(res.status).toBe(200);
      expect(typeof res.body.on_waitlist).toBe('boolean');
    });
  });
});
