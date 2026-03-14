const { request, createTestUser, getAdminToken } = require('./setup');

describe('Credits', () => {
  let testUser;
  let testToken;

  beforeAll(async () => {
    testUser = await createTestUser('cred');
    testToken = testUser.accessToken;

    // Give credits
    const adminToken = await getAdminToken();
    await request
      .post(`/api/admin/users/${testUser.user.id}/adjust-credits`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ amount: 25, reason: 'Credit test setup' });
  });

  describe('GET /api/credits/balance', () => {
    it('returns correct balance', async () => {
      const res = await request
        .get('/api/credits/balance')
        .set('Authorization', `Bearer ${testToken}`);

      expect(res.status).toBe(200);
      expect(typeof res.body.balance).toBe('number');
      expect(res.body.balance).toBe(25);
    });

    it('requires auth', async () => {
      const res = await request.get('/api/credits/balance');
      expect(res.status).toBe(401);
    });
  });

  describe('GET /api/credits/history', () => {
    it('returns ledger entries in order', async () => {
      const res = await request
        .get('/api/credits/history')
        .set('Authorization', `Bearer ${testToken}`);

      expect(res.status).toBe(200);
      expect(Array.isArray(res.body.history)).toBe(true);
      expect(res.body.balance).toBe(25);

      // Verify there's at least one entry from the admin adjustment
      const adjustment = res.body.history.find(
        (e) => e.type === 'manual_adjustment'
      );
      expect(adjustment).toBeDefined();
      expect(adjustment.amount).toBe(25);
    });
  });

  describe('Balance matches ledger sum', () => {
    it('balance equals sum of all ledger entries', async () => {
      const balanceRes = await request
        .get('/api/credits/balance')
        .set('Authorization', `Bearer ${testToken}`);

      const historyRes = await request
        .get('/api/credits/history?limit=100')
        .set('Authorization', `Bearer ${testToken}`);

      const sumFromLedger = historyRes.body.history.reduce(
        (sum, entry) => sum + entry.amount,
        0
      );

      expect(balanceRes.body.balance).toBe(sumFromLedger);
    });
  });

  describe('Multiple adjustments track correctly', () => {
    it('adding more credits updates balance', async () => {
      const adminToken = await getAdminToken();

      await request
        .post(`/api/admin/users/${testUser.user.id}/adjust-credits`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ amount: 10, reason: 'Second adjustment' });

      const res = await request
        .get('/api/credits/balance')
        .set('Authorization', `Bearer ${testToken}`);

      expect(res.body.balance).toBe(35);
    });
  });
});
