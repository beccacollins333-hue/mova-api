const { request, createTestUser, getAdminToken } = require('./setup');

describe('Referrals', () => {
  describe('GET /api/referrals', () => {
    it('returns referral stats and code for authenticated user', async () => {
      const user = await createTestUser('ref');

      const res = await request
        .get('/api/referrals')
        .set('Authorization', `Bearer ${user.accessToken}`);

      expect(res.status).toBe(200);
      expect(res.body.referral_code).toBeDefined();
      expect(res.body.stats).toBeDefined();
      expect(res.body.stats.total_referrals).toBeDefined();
      expect(res.body.stats.credited).toBeDefined();
      expect(res.body.stats.pending).toBeDefined();
      expect(Array.isArray(res.body.referrals)).toBe(true);
    });

    it('requires auth', async () => {
      const res = await request.get('/api/referrals');
      expect(res.status).toBe(401);
    });
  });

  describe('POST /api/referrals/credit/:referralId', () => {
    it('rejects non-admin', async () => {
      const user = await createTestUser('refnonadmin');

      const res = await request
        .post('/api/referrals/credit/00000000-0000-0000-0000-000000000000')
        .set('Authorization', `Bearer ${user.accessToken}`);

      expect(res.status).toBe(403);
    });

    it('returns 404 for invalid referral id', async () => {
      const adminToken = await getAdminToken();

      const res = await request
        .post('/api/referrals/credit/00000000-0000-0000-0000-000000000000')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(404);
    });
  });
});
