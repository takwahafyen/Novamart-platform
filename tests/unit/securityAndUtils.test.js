import { describe, test, expect, beforeEach, afterEach, vi } from 'vitest';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import generateToken from '../../backend/utils/createToken.mjs';
import User from '../../backend/models/User.mjs';
import api, { getAuthToken } from '../../frontend/services/api.js';

describe('Security & Utils - Unit Tests', () => {
  beforeEach(() => {
    process.env.JWT_SECRET = 'unit_test_jwt_secret_12345';
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  describe('generateToken', () => {
    test('should sign a valid JWT containing userId and expiration', () => {
      const userId = '507f1f77bcf86cd799439011';
      const token = generateToken(userId);

      expect(typeof token).toBe('string');
      const decoded = jwt.verify(token, process.env.JWT_SECRET);
      expect(decoded.userId).toBe(userId);
      expect(decoded.exp).toBeTypeOf('number');
    });
  });

  describe('User Model - Password Verification', () => {
    test('matchPassword should return true for matching password and false otherwise', async () => {
      const plain = 'StrongPass123';
      const hashedPassword = await bcrypt.hash(plain, 10);
      const user = new User({
        firstName: 'Test',
        lastName: 'User',
        email: 'unit@novamart.com',
        password: hashedPassword,
      });

      expect(await user.matchPassword(plain)).toBe(true);
      expect(await user.matchPassword('WrongPass999')).toBe(false);
    });

    test('should default isAdmin to false on new User instances', () => {
      const user = new User({
        firstName: 'Regular',
        lastName: 'Customer',
        email: 'customer@novamart.com',
        password: 'hashedpassword',
      });

      expect(user.isAdmin).toBe(false);
    });
  });

  describe('Frontend API Client (frontend/services/api.js)', () => {
    test('getAuthToken should return null when window is undefined (SSR)', () => {
      expect(getAuthToken()).toBeNull();
    });

    test('getAuthToken should extract token from browser localStorage', () => {
      vi.stubGlobal('window', {});
      vi.stubGlobal('localStorage', {
        getItem: vi.fn().mockReturnValue(JSON.stringify({ token: 'jwt_abc_123' })),
      });

      expect(getAuthToken()).toBe('jwt_abc_123');
    });

    test('api.orders.create should attach Bearer token and parse JSON response', async () => {
      vi.stubGlobal('window', {});
      vi.stubGlobal('localStorage', {
        getItem: vi.fn().mockReturnValue(JSON.stringify({ token: 'my_jwt_token' })),
      });

      const mockFetch = vi.fn().mockResolvedValue({
        ok: true,
        headers: { get: () => 'application/json' },
        json: async () => ({ _id: 'order_123', cartTotal: 99 }),
      });
      vi.stubGlobal('fetch', mockFetch);

      const res = await api.orders.create({ items: [{ productId: '507f1f77bcf86cd799439011', qty: 1 }] });

      expect(res).toEqual({ _id: 'order_123', cartTotal: 99 });
      expect(mockFetch).toHaveBeenCalledTimes(1);
      const [, fetchOptions] = mockFetch.mock.calls[0];
      expect(fetchOptions.method).toBe('POST');
      expect(fetchOptions.headers.Authorization).toBe('Bearer my_jwt_token');
    });

    test('api request should throw enriched Error when response is not ok', async () => {
      vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
        ok: false,
        status: 401,
        headers: { get: () => 'application/json' },
        json: async () => ({ message: 'Invalid email or password' }),
      }));

      await expect(api.auth.login('bad@test.com', 'wrong')).rejects.toMatchObject({
        message: 'Invalid email or password',
        status: 401,
      });
    });

    test('all remaining api client helper methods call expected endpoints', async () => {
      const mockFetch = vi.fn().mockResolvedValue({
        ok: true,
        headers: { get: () => 'application/json' },
        json: async () => ({ ok: true }),
      });
      vi.stubGlobal('fetch', mockFetch);

      await api.auth.register({
        firstName: 'A',
        lastName: 'B',
        email: 'a@b.com',
        password: 'Password1',
      });
      await api.auth.getProfile();
      await api.products.getAll();
      await api.products.getById('123');
      await api.products.getByCategory('shoes');
      await api.orders.getMyOrders();
      await api.orders.getById('456');
      await api.categories.getAll();
      await api.health();

      expect(mockFetch).toHaveBeenCalledTimes(9);
      const calledUrls = mockFetch.mock.calls.map((c) => c[0]);
      expect(calledUrls.some((u) => u.endsWith('/users/register'))).toBe(true);
      expect(calledUrls.some((u) => u.endsWith('/users/profile'))).toBe(true);
      expect(calledUrls.some((u) => u.endsWith('/products'))).toBe(true);
      expect(calledUrls.some((u) => u.endsWith('/products/123'))).toBe(true);
      expect(calledUrls.some((u) => u.endsWith('/products/category/shoes'))).toBe(true);
      expect(calledUrls.some((u) => u.endsWith('/orders/myorders'))).toBe(true);
      expect(calledUrls.some((u) => u.endsWith('/orders/456'))).toBe(true);
      expect(calledUrls.some((u) => u.endsWith('/categories'))).toBe(true);
      expect(calledUrls.some((u) => u.endsWith('/health'))).toBe(true);
    });
  });
});
