const { request, createTestUser, getAdminToken, getAvailableClassInstance } = require('./setup');

describe('Edge Cases', () => {
  describe('Double booking prevention', () => {
    it('prevents booking same class twice', async () => {
      const user = await createTestUser('dbl');
      const adminToken = await getAdminToken();

      await request
        .post(`/api/admin/users/${user.user.id}/adjust-credits`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ amount: 100, reason: 'Double booking test' });

      const instance = await getAvailableClassInstance(user.accessToken);
      if (!instance) return;

      // First booking
      const first = await request
        .post('/api/bookings')
        .set('Authorization', `Bearer ${user.accessToken}`)
        .send({ class_instance_id: instance.instance_id });
      expect(first.status).toBe(201);

      // Second booking — same class
      const second = await request
        .post('/api/bookings')
        .set('Authorization', `Bearer ${user.accessToken}`)
        .send({ class_instance_id: instance.instance_id });
      expect([400, 409]).toContain(second.status);
    });
  });

  describe('Insufficient credits', () => {
    it('rejects booking when user has no credits', async () => {
      const user = await createTestUser('nocred');
      // Don't give any credits

      const instance = await getAvailableClassInstance(user.accessToken);
      if (!instance) return;

      const res = await request
        .post('/api/bookings')
        .set('Authorization', `Bearer ${user.accessToken}`)
        .send({ class_instance_id: instance.instance_id });

      expect([400, 402]).toContain(res.status);
    });
  });

  describe('Invalid QR codes', () => {
    it('rejects completely fabricated QR code', async () => {
      const res = await request
        .post('/api/bookings/00000000-0000-0000-0000-000000000000/check-in')
        .send({ qr_code: 'fabricated-qr-code-that-does-not-exist' });

      expect([400, 404]).toContain(res.status);
    });

    it('rejects empty QR code', async () => {
      const res = await request
        .post('/api/bookings/00000000-0000-0000-0000-000000000000/check-in')
        .send({ qr_code: '' });

      expect([400, 404]).toContain(res.status);
    });
  });

  describe('Credit ledger integrity', () => {
    it('balance never goes negative via API', async () => {
      const user = await createTestUser('negbal');
      const adminToken = await getAdminToken();

      // Give 5 credits
      await request
        .post(`/api/admin/users/${user.user.id}/adjust-credits`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ amount: 5, reason: 'Small balance test' });

      // Check balance
      const balRes = await request
        .get('/api/credits/balance')
        .set('Authorization', `Bearer ${user.accessToken}`);

      expect(balRes.body.balance).toBe(5);

      // Try to book a class that costs more than 5 credits (most cost 6+)
      const instance = await getAvailableClassInstance(user.accessToken);
      if (!instance || instance.credit_cost <= 5) return;

      const bookRes = await request
        .post('/api/bookings')
        .set('Authorization', `Bearer ${user.accessToken}`)
        .send({ class_instance_id: instance.instance_id });

      // Should be rejected
      expect([400, 402]).toContain(bookRes.status);

      // Balance unchanged
      const afterRes = await request
        .get('/api/credits/balance')
        .set('Authorization', `Bearer ${user.accessToken}`);

      expect(afterRes.body.balance).toBe(5);
    });

    it('admin adjustment with negative amount reduces balance', async () => {
      const user = await createTestUser('negadj');
      const adminToken = await getAdminToken();

      await request
        .post(`/api/admin/users/${user.user.id}/adjust-credits`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ amount: 20, reason: 'Setup' });

      await request
        .post(`/api/admin/users/${user.user.id}/adjust-credits`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ amount: -5, reason: 'Negative adjustment' });

      const balRes = await request
        .get('/api/credits/balance')
        .set('Authorization', `Bearer ${user.accessToken}`);

      expect(balRes.body.balance).toBe(15);
    });
  });

  describe('Subscription edge cases', () => {
    it('cannot cancel when no active subscription', async () => {
      const user = await createTestUser('nosubcancel');

      const res = await request
        .post('/api/subscriptions/cancel')
        .set('Authorization', `Bearer ${user.accessToken}`);

      expect([400, 404]).toContain(res.status);
    });

    it('rejects invalid plan slug', async () => {
      const user = await createTestUser('badplan');

      const res = await request
        .post('/api/subscriptions')
        .set('Authorization', `Bearer ${user.accessToken}`)
        .send({ plan_slug: 'nonexistent-plan' });

      expect([400, 404]).toContain(res.status);
    });
  });

  describe('Reviews edge cases', () => {
    it('requires auth to create review', async () => {
      const res = await request
        .post('/api/reviews/studios/00000000-0000-0000-0000-000000000000')
        .send({ booking_id: '00000000-0000-0000-0000-000000000000', rating: 5 });

      expect(res.status).toBe(401);
    });

    it('rejects review without completed booking', async () => {
      const user = await createTestUser('badreview');

      const res = await request
        .post('/api/reviews/studios/00000000-0000-0000-0000-000000000000')
        .set('Authorization', `Bearer ${user.accessToken}`)
        .send({
          booking_id: '00000000-0000-0000-0000-000000000000',
          rating: 5,
          comment: 'Should fail',
        });

      expect(res.status).toBe(400);
    });
  });

  describe('Input validation', () => {
    it('rejects register with missing fields', async () => {
      const res = await request
        .post('/api/auth/register')
        .send({ email: 'incomplete@test.com' });

      expect(res.status).toBe(400);
    });

    it('rejects booking with missing class_instance_id', async () => {
      const user = await createTestUser('noclassid');

      const res = await request
        .post('/api/bookings')
        .set('Authorization', `Bearer ${user.accessToken}`)
        .send({});

      expect(res.status).toBe(400);
    });

    it('rejects promo redeem without code', async () => {
      const user = await createTestUser('nocode2');

      const res = await request
        .post('/api/promos/redeem')
        .set('Authorization', `Bearer ${user.accessToken}`)
        .send({});

      expect(res.status).toBe(400);
    });
  });
});
