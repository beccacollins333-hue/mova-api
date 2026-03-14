require('dotenv').config();
const supertest = require('supertest');

// Test against the running API server
const BASE_URL = process.env.TEST_API_URL || 'http://localhost:3000';
const request = supertest(BASE_URL);

// Helper: login and get token
async function getToken(email, password) {
  const res = await request
    .post('/api/auth/login')
    .send({ email, password });
  return res.body.accessToken;
}

// Helper: get admin token
async function getAdminToken() {
  return getToken('admin@mova.app', 'admin123');
}

// Helper: register a unique test user and return { user, accessToken, refreshToken }
async function createTestUser(suffix = '') {
  const unique = `test${Date.now()}${suffix}`;
  const res = await request
    .post('/api/auth/register')
    .send({
      email: `${unique}@test.com`,
      password: 'testpass123',
      first_name: 'Test',
      last_name: 'User',
    });
  return res.body;
}

// Helper: get a class instance with available spots
async function getAvailableClassInstance(token) {
  const adminToken = await getAdminToken();
  const studiosRes = await request
    .get('/api/admin/studios')
    .set('Authorization', `Bearer ${adminToken}`);

  if (!studiosRes.body.studios || studiosRes.body.studios.length === 0) {
    throw new Error('No studios found');
  }

  const studioId = studiosRes.body.studios[0].id;
  const scheduleRes = await request
    .get(`/api/studios/${studioId}/schedule`)
    .set('Authorization', `Bearer ${token || adminToken}`);

  const available = (scheduleRes.body.schedule || []).find(
    (s) => s.status === 'scheduled' && s.spots_booked < s.capacity
  );
  return available;
}

module.exports = { request, getToken, getAdminToken, createTestUser, getAvailableClassInstance, BASE_URL };
