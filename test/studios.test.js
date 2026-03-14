const { request, createTestUser, getAdminToken } = require('./setup');

describe('Studios', () => {
  describe('GET /api/studios', () => {
    it('returns studio list', async () => {
      const res = await request.get('/api/studios');

      expect(res.status).toBe(200);
      expect(Array.isArray(res.body.studios)).toBe(true);
      expect(res.body.studios.length).toBeGreaterThan(0);

      const studio = res.body.studios[0];
      expect(studio.id).toBeDefined();
      expect(studio.name).toBeDefined();
      expect(studio.categories).toBeDefined();
    });

    it('filters by category', async () => {
      const allRes = await request.get('/api/studios');
      const firstStudio = allRes.body.studios[0];
      const category = Array.isArray(firstStudio.categories)
        ? firstStudio.categories[0]
        : null;

      if (!category) return;

      const res = await request.get(`/api/studios?category=${category}`);
      expect(res.status).toBe(200);
      res.body.studios.forEach((s) => {
        const cats = Array.isArray(s.categories) ? s.categories : [];
        expect(cats).toContain(category);
      });
    });

    it('supports search', async () => {
      const res = await request.get('/api/studios?search=zen');
      expect(res.status).toBe(200);
      // Should return results or empty array
      expect(Array.isArray(res.body.studios)).toBe(true);
    });
  });

  describe('GET /api/studios/:slug', () => {
    it('returns studio detail with classes', async () => {
      const listRes = await request.get('/api/studios');
      const studio = listRes.body.studios[0];

      const res = await request.get(`/api/studios/${studio.slug}`);
      expect(res.status).toBe(200);
      expect(res.body.studio).toBeDefined();
      expect(res.body.studio.name).toBe(studio.name);
      expect(Array.isArray(res.body.classes)).toBe(true);
    });

    it('returns 404 for non-existent slug', async () => {
      const res = await request.get('/api/studios/nonexistent-studio-slug');
      expect(res.status).toBe(404);
    });
  });

  describe('POST /api/studios/:id/favorite', () => {
    it('toggles favorite', async () => {
      const user = await createTestUser('fav');

      const listRes = await request.get('/api/studios');
      const studioId = listRes.body.studios[0].id;

      const res = await request
        .post(`/api/studios/${studioId}/favorite`)
        .set('Authorization', `Bearer ${user.accessToken}`);

      expect(res.status).toBe(200);
      expect(typeof res.body.favorited).toBe('boolean');

      // Toggle back
      const res2 = await request
        .post(`/api/studios/${studioId}/favorite`)
        .set('Authorization', `Bearer ${user.accessToken}`);

      expect(res2.status).toBe(200);
      expect(res2.body.favorited).toBe(!res.body.favorited);
    });

    it('requires auth', async () => {
      const res = await request
        .post('/api/studios/00000000-0000-0000-0000-000000000000/favorite');
      expect(res.status).toBe(401);
    });
  });

  describe('GET /api/studios/:id/schedule', () => {
    it('returns class schedule', async () => {
      const adminToken = await getAdminToken();
      const studiosRes = await request
        .get('/api/admin/studios')
        .set('Authorization', `Bearer ${adminToken}`);
      const studioId = studiosRes.body.studios[0].id;

      const res = await request.get(`/api/studios/${studioId}/schedule`);
      expect(res.status).toBe(200);
      expect(Array.isArray(res.body.schedule)).toBe(true);
    });
  });
});
