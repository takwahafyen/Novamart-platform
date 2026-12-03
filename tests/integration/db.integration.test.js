import { describe, test, expect, beforeAll, afterAll } from 'vitest';
import mongoose from 'mongoose';
import request from 'supertest';
import app from '../../backend/app.js';
import User from '../../backend/models/User.mjs';
import Category from '../../backend/models/Category.js';
import Product from '../../backend/models/productModel.js';
import Order from '../../backend/models/orderModel.js';

const MONGO_TEST_URI =
  process.env.MONGO_TEST_URI ||
  process.env.MONGO_URI ||
  'mongodb://127.0.0.1:27017/novamart_test';

process.env.JWT_SECRET = process.env.JWT_SECRET || 'integration_test_jwt_secret_12345';

describe('Full Database Integration Tests (Vitest + Supertest + MongoDB)', () => {
  let customerToken;
  let customerId;
  let otherCustomerToken;
  let adminToken;
  let categoryId;
  let productId;
  let orderId;

  beforeAll(async () => {
    await mongoose.connect(MONGO_TEST_URI, {
      useNewUrlParser: true,
      useUnifiedTopology: true,
    });

    // Clean test database before suite
    await Promise.all([
      User.deleteMany({}),
      Category.deleteMany({}),
      Product.deleteMany({}),
      Order.deleteMany({}),
    ]);

    // Seed Admin user
    await User.create({
      firstName: 'Admin',
      lastName: 'NovaMart',
      email: 'admin.test@novamart.com',
      password: 'AdminPassword1',
      isAdmin: true,
    });
  });

  afterAll(async () => {
    await Promise.all([
      User.deleteMany({}),
      Category.deleteMany({}),
      Product.deleteMany({}),
      Order.deleteMany({}),
    ]);
    await mongoose.disconnect();
  });

  describe('User Registration, Login & RBAC', () => {
    test('POST /api/users/register creates a non-admin user and returns JWT', async () => {
      const res = await request(app).post('/api/users/register').send({
        firstName: 'Alice',
        lastName: 'Shopper',
        email: 'alice.test@novamart.com',
        password: 'Password123',
      });

      expect(res.status).toBe(201);
      expect(res.body).toHaveProperty('token');
      expect(res.body.isAdmin).toBe(false);
      expect(res.body).not.toHaveProperty('password');

      customerToken = res.body.token;
      customerId = res.body._id;
    });

    test('POST /api/users/register rejects duplicate email with 400', async () => {
      const res = await request(app).post('/api/users/register').send({
        firstName: 'Alice',
        lastName: 'Duplicate',
        email: 'alice.test@novamart.com',
        password: 'Password123',
      });

      expect(res.status).toBe(400);
      expect(res.body.message).toBe('User already exists');
    });

    test('POST /api/users/login succeeds for valid credentials and fails on wrong password', async () => {
      const badRes = await request(app).post('/api/users/login').send({
        email: 'alice.test@novamart.com',
        password: 'WrongPassword1',
      });
      expect(badRes.status).toBe(401);

      const adminRes = await request(app).post('/api/users/login').send({
        email: 'admin.test@novamart.com',
        password: 'AdminPassword1',
      });
      expect(adminRes.status).toBe(200);
      expect(adminRes.body.isAdmin).toBe(true);
      adminToken = adminRes.body.token;

      // Also verify non-password modification does not break password matching
      const adminDoc = await User.findOne({ email: 'admin.test@novamart.com' });
      adminDoc.firstName = 'SuperAdmin';
      await adminDoc.save();
      const reLoginRes = await request(app).post('/api/users/login').send({
        email: 'admin.test@novamart.com',
        password: 'AdminPassword1',
      });
      expect(reLoginRes.status).toBe(200);
    });

    test('GET /api/users/profile returns current user without password', async () => {
      const res = await request(app)
        .get('/api/users/profile')
        .set('Authorization', `Bearer ${customerToken}`);

      expect(res.status).toBe(200);
      expect(res.body.email).toBe('alice.test@novamart.com');
      expect(res.body).not.toHaveProperty('password');
    });

    test('GET /api/users enforces admin guard and strips passwords for admins', async () => {
      const forbidden = await request(app)
        .get('/api/users')
        .set('Authorization', `Bearer ${customerToken}`);
      expect(forbidden.status).toBe(403);

      const allowed = await request(app)
        .get('/api/users')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(allowed.status).toBe(200);
      expect(Array.isArray(allowed.body)).toBe(true);
      allowed.body.forEach((user) => expect(user).not.toHaveProperty('password'));
    });
  });

  describe('Categories & Products CRUD', () => {
    test('non-admin cannot create categories (403); admin can create & public can list', async () => {
      const denied = await request(app)
        .post('/api/categories')
        .set('Authorization', `Bearer ${customerToken}`)
        .send({ name: 'Sneakers' });
      expect(denied.status).toBe(403);

      const created = await request(app)
        .post('/api/categories')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ name: 'Sneakers' });
      expect(created.status).toBe(201);
      categoryId = created.body._id;

      const list = await request(app).get('/api/categories');
      expect(list.status).toBe(200);
      expect(list.body.some((c) => c._id === categoryId)).toBe(true);
    });

    test('admin can create product and public can query by list, ID, and category', async () => {
      const created = await request(app)
        .post('/api/products')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          name: 'Nova Air Sneakers',
          brand: 'Nova',
          quantity: 10,
          categoryId,
          description: 'Comfortable everyday sneakers for integration testing.',
          price: 75.5,
          countInStock: 5,
        });

      expect(created.status).toBe(201);
      productId = created.body._id;

      const byId = await request(app).get(`/api/products/${productId}`);
      expect(byId.status).toBe(200);
      expect(byId.body.price).toBe(75.5);

      const byCategory = await request(app).get('/api/products/category/Sneakers');
      expect(byCategory.status).toBe(200);
      expect(byCategory.body).toHaveLength(1);

      const invalidId = await request(app).get('/api/products/invalid-id');
      expect(invalidId.status).toBe(400);
    });
  });

  describe('Orders, Server-Side Total & Stock Integrity', () => {
    test('POST /api/orders rejects requests exceeding stock and keeps stock unchanged', async () => {
      const res = await request(app)
        .post('/api/orders')
        .set('Authorization', `Bearer ${customerToken}`)
        .send({
          first_name: 'Alice',
          last_name: 'Shopper',
          phone: '12345678',
          email: 'alice.test@novamart.com',
          country: 'Tunisia',
          address: '123 Avenue Habib Bourguiba',
          city: 'Tunis',
          state: 'Tunis',
          pincode: '1000',
          paymentMethod: 'COD',
          items: [{ productId, qty: 20 }],
        });

      expect(res.status).toBe(400);
      expect(res.body.message).toMatch(/Insufficient stock/i);

      const productAfter = await Product.findById(productId);
      expect(productAfter.countInStock).toBe(5);
    });

    test('POST /api/orders computes cartTotal server-side, forces Pending, and decrements stock', async () => {
      const res = await request(app)
        .post('/api/orders')
        .set('Authorization', `Bearer ${customerToken}`)
        .send({
          first_name: 'Alice',
          last_name: 'Shopper',
          phone: '12345678',
          email: 'alice.test@novamart.com',
          country: 'Tunisia',
          address: '123 Avenue Habib Bourguiba',
          city: 'Tunis',
          state: 'Tunis',
          pincode: '1000',
          paymentMethod: 'COD',
          cartTotal: 0.01, // Tampered value should be stripped/ignored by Zod & server logic
          orderStatus: 'Delivered', // Should be forced to Pending
          items: [{ productId, qty: 2 }],
        });

      expect(res.status).toBe(201);
      expect(res.body.cartTotal).toBe(151); // 75.5 * 2
      expect(res.body.orderStatus).toBe('Pending');
      expect(res.body.user).toBe(customerId);
      orderId = res.body._id;

      const productAfter = await Product.findById(productId);
      expect(productAfter.countInStock).toBe(3);
    });

    test('order ownership & admin status update guards work properly', async () => {
      // Register a second customer
      const bobRes = await request(app).post('/api/users/register').send({
        firstName: 'Bob',
        lastName: 'Other',
        email: 'bob.test@novamart.com',
        password: 'Password123',
      });
      otherCustomerToken = bobRes.body.token;

      // Bob cannot read Alice's order
      const bobRead = await request(app)
        .get(`/api/orders/${orderId}`)
        .set('Authorization', `Bearer ${otherCustomerToken}`);
      expect(bobRead.status).toBe(403);

      // Alice can read her own order via /myorders
      const myOrders = await request(app)
        .get('/api/orders/myorders')
        .set('Authorization', `Bearer ${customerToken}`);
      expect(myOrders.status).toBe(200);
      expect(myOrders.body.some((o) => o._id === orderId)).toBe(true);

      // Customer cannot update status
      const customerUpdate = await request(app)
        .put(`/api/orders/${orderId}`)
        .set('Authorization', `Bearer ${customerToken}`)
        .send({ orderStatus: 'Shipped' });
      expect(customerUpdate.status).toBe(403);

      // Admin can update status
      const adminUpdate = await request(app)
        .put(`/api/orders/${orderId}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ orderStatus: 'Shipped' });
      expect(adminUpdate.status).toBe(200);
      expect(adminUpdate.body.orderStatus).toBe('Shipped');
    });

    test('GET /api/dashboard/dashboard-data returns metrics only to admins', async () => {
      const denied = await request(app)
        .get('/api/dashboard/dashboard-data')
        .set('Authorization', `Bearer ${customerToken}`);
      expect(denied.status).toBe(403);

      const allowed = await request(app)
        .get('/api/dashboard/dashboard-data')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(allowed.status).toBe(200);
      expect(allowed.body.orderCount).toBe(1);
      expect(allowed.body.productCount).toBe(1);
      expect(allowed.body.categoryCount).toBe(1);
    });
  });
});
