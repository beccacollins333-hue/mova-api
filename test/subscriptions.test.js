const { request, createTestUser } = require('./setup');

describe('Subscriptions', () => {
  describe('GET /api/subscriptions/plans', () => {
    it('returns all 5 plans', async () => {
      const res = await request.get('/api/subscriptions/plans');

      expect(res.status).toBe(200);
      expect(res.body.plans.length).toBe(5);

      const names = res.body.plans.map((p) => p.name);
      expect(names).toContain('Starter');
      expect(names).toContain('Happiness');
      expect(names).toContain('Joy');
      expect(names).toContain('Bliss');
      expect(names).toContain('Ecstasy');

      // Verify pricing
      const starter = res.body.plans.find((p) => p.slug === 'starter');
      expect(starter.price_cents).toBe(1900);
      expect(starter.credits).toBe(40);
    });
  });

  describe('POST /api/subscriptions — subscribe', () => {
    it('subscribes user and allocates credits', async () => {
      const user = await createTestUser('sub');

      const res = await request
        .post('/api/subscriptions')
        .set('Authorization', `Bearer ${user.accessToken}`)
        .send({ plan_slug: 'starter' });

      expect(res.status).toBe(201);
      expect(res.body.subscription).toBeDefined();
      expect(res.body.subscription.credit_balance).toBe(40);
      expect(res.body.message).toContain('Subscribed to Starter');
    });

    it('rejects duplicate subscription', async () => {
      const user = await createTestUser('subdup');

      await request
        .post('/api/subscriptions')
        .set('Authorization', `Bearer ${user.accessToken}`)
        .send({ plan_slug: 'starter' });

      const res = await request
        .post('/api/subscriptions')
        .set('Authorization', `Bearer ${user.accessToken}`)
        .send({ plan_slug: 'happiness' });

      expect(res.status).toBe(409);
    });
  });

  describe('GET /api/subscriptions/current', () => {
    it('returns active subscription', async () => {
      const user = await createTestUser('subcur');
      await request
        .post('/api/subscriptions')
        .set('Authorization', `Bearer ${user.accessToken}`)
        .send({ plan_slug: 'happiness' });

      const res = await request
        .get('/api/subscriptions/current')
        .set('Authorization', `Bearer ${user.accessToken}`);

      expect(res.status).toBe(200);
      expect(res.body.subscription).toBeDefined();
      expect(res.body.subscription.plan_name).toBe('Happiness');
      expect(res.body.subscription.credit_balance).toBe(65);
    });

    it('returns null when no subscription', async () => {
      const user = await createTestUser('nosub');

      const res = await request
        .get('/api/subscriptions/current')
        .set('Authorization', `Bearer ${user.accessToken}`);

      expect(res.status).toBe(200);
      expect(res.body.subscription).toBeNull();
    });
  });

  describe('POST /api/subscriptions/cancel', () => {
    it('cancels subscription and expires credits', async () => {
      const user = await createTestUser('subcan');
      await request
        .post('/api/subscriptions')
        .set('Authorization', `Bearer ${user.accessToken}`)
        .send({ plan_slug: 'starter' });

      const res = await request
        .post('/api/subscriptions/cancel')
        .set('Authorization', `Bearer ${user.accessToken}`);

      expect(res.status).toBe(200);
      expect(res.body.message).toContain('cancelled');

      // Verify credits expired
      const balRes = await request
        .get('/api/credits/balance')
        .set('Authorization', `Bearer ${user.accessToken}`);

      expect(balRes.body.balance).toBe(0);
    });
  });
});
