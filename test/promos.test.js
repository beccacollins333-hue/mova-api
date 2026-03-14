const { request, createTestUser, getAdminToken } = require('./setup');

describe('Promos', () => {
  let promoCode;

  beforeAll(async () => {
    // Create a unique promo code for testing
    const adminToken = await getAdminToken();
    promoCode = `TEST${Date.now()}`;
    await request
      .post('/api/promos')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        code: promoCode,
        type: 'credits',
        value: 15,
        max_uses: 2,
        valid_from: new Date().toISOString(),
        valid_until: null,
        first_purchase_only: false,
      });
  });

  describe('POST /api/promos/redeem', () => {
    it('valid code adds credits', async () => {
      const user = await createTestUser('promo');

      const res = await request
        .post('/api/promos/redeem')
        .set('Authorization', `Bearer ${user.accessToken}`)
        .send({ code: promoCode });

      expect(res.status).toBe(200);
      expect(res.body.message).toContain('credits added');
      expect(res.body.credit_balance).toBe(15);
    });

    it('already redeemed returns error', async () => {
      const user = await createTestUser('promo2');

      // Redeem once
      await request
        .post('/api/promos/redeem')
        .set('Authorization', `Bearer ${user.accessToken}`)
        .send({ code: promoCode });

      // Try again
      const res = await request
        .post('/api/promos/redeem')
        .set('Authorization', `Bearer ${user.accessToken}`)
        .send({ code: promoCode });

      expect([400, 409]).toContain(res.status);
      expect(res.body.error).toBeDefined();
    });

    it('max uses exceeded returns error', async () => {
      // Create a promo with max_uses=1
      const adminToken = await getAdminToken();
      const limitedCode = `LIM${Date.now()}`;
      await request
        .post('/api/promos')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          code: limitedCode,
          type: 'credits',
          value: 5,
          max_uses: 1,
          valid_from: new Date().toISOString(),
          first_purchase_only: false,
        });

      // First user redeems
      const user1 = await createTestUser('lim1');
      await request
        .post('/api/promos/redeem')
        .set('Authorization', `Bearer ${user1.accessToken}`)
        .send({ code: limitedCode });

      // Second user tries
      const user2 = await createTestUser('lim2');
      const res = await request
        .post('/api/promos/redeem')
        .set('Authorization', `Bearer ${user2.accessToken}`)
        .send({ code: limitedCode });

      expect(res.status).toBe(400);
      expect(res.body.error).toBeDefined();
    });

    it('expired code returns error', async () => {
      const adminToken = await getAdminToken();
      const expiredCode = `EXP${Date.now()}`;
      await request
        .post('/api/promos')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          code: expiredCode,
          type: 'credits',
          value: 5,
          valid_from: '2020-01-01',
          valid_until: '2020-12-31',
          first_purchase_only: false,
        });

      const user = await createTestUser('expired');
      const res = await request
        .post('/api/promos/redeem')
        .set('Authorization', `Bearer ${user.accessToken}`)
        .send({ code: expiredCode });

      expect([400, 404]).toContain(res.status);
      expect(res.body.error).toBeDefined();
    });

    it('nonexistent code returns error', async () => {
      const user = await createTestUser('nocode');
      const res = await request
        .post('/api/promos/redeem')
        .set('Authorization', `Bearer ${user.accessToken}`)
        .send({ code: 'DOESNOTEXIST999' });

      expect([400, 404]).toContain(res.status);
    });
  });
});
