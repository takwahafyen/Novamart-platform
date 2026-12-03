import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

const API_URL = process.env.E2E_API_URL || 'http://127.0.0.1:5000/api';

test.describe('NovaMart Storefront E2E Journeys', () => {
  test('Homepage loads cleanly without uncaught errors', async ({ page }) => {
    const pageErrors = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    const response = await page.goto('/');
    expect(response?.status()).toBeLessThan(400);

    // Wait for the 1s MyApp preloader to clear
    await expect(page.locator('header')).toBeVisible();
    expect(pageErrors).toEqual([]);
  });

  test('Login and Home pages have zero critical WCAG accessibility violations', async ({ page }) => {
    await page.goto('/page/account/login');
    await expect(page.locator('#email')).toBeVisible();

    const loginScan = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa'])
      .analyze();

    const criticalLoginViolations = loginScan.violations.filter(
      (v) => v.impact === 'critical'
    );
    expect(criticalLoginViolations).toEqual([]);

    await page.goto('/');
    await expect(page.locator('header')).toBeVisible();

    const homeScan = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa'])
      .analyze();

    const criticalHomeViolations = homeScan.violations.filter(
      (v) => v.impact === 'critical'
    );
    expect(criticalHomeViolations).toEqual([]);
  });

  test('Login displays error alert on invalid credentials', async ({ page }) => {
    await page.goto('/page/account/login');

    await page.locator('#email').fill('nonexistent@novamart.com');
    await page.locator('#password').fill('WrongPass123');
    await page.getByRole('button', { name: /login/i }).click();

    await expect(page.locator('.alert-danger')).toBeVisible();
    await expect(page.locator('.alert-danger')).toContainText(/invalid email or password/i);
  });

  test('Customer can register and then log in to receive a JWT session', async ({ page }) => {
    const uniqueEmail = `e2e_${Date.now()}@novamart.com`;
    const password = 'Password123';

    await page.goto('/page/account/register');

    await page.locator('#firstName').fill('E2E');
    await page.locator('#lastName').fill('Shopper');
    await page.locator('#email').fill(uniqueEmail);
    await page.locator('#password').fill(password);
    await page.getByRole('button', { name: /register/i }).click();

    await page.waitForURL('**/page/account/login');

    await page.locator('#email').fill(uniqueEmail);
    await page.locator('#password').fill(password);
    await page.getByRole('button', { name: /login/i }).click();

    await page.waitForURL('**/');

    const storedUser = await page.evaluate(() => {
      const raw = localStorage.getItem('user');
      return raw ? JSON.parse(raw) : null;
    });

    expect(storedUser).not.toBeNull();
    expect(storedUser.email).toBe(uniqueEmail);
    expect(typeof storedUser.token).toBe('string');
  });

  test('Unauthenticated visitor on /page/account/checkout sees Login screen', async ({ page }) => {
    await page.goto('/page/account/checkout');

    await expect(page.locator('h3', { hasText: 'Login' })).toBeVisible();
    await expect(page.locator('#email')).toBeVisible();
  });

  test('Customer logs in, adds product via UI, checks out, places order, and cleans up', async ({
    page,
    request,
  }) => {
    let adminToken;
    let categoryId;
    let productId;
    let orderId;

    try {
      // 1. Login as seeded admin via API to create a real test product in MongoDB
      const adminLoginRes = await request.post(`${API_URL}/users/login`, {
        data: {
          email: process.env.ADMIN_EMAIL || 'admin@novamart.com',
          password: process.env.ADMIN_PASSWORD || 'Admin@12345',
        },
      });
      expect(adminLoginRes.ok()).toBeTruthy();
      adminToken = (await adminLoginRes.json()).token;

      const categoryRes = await request.post(`${API_URL}/categories`, {
        headers: { Authorization: `Bearer ${adminToken}` },
        data: { name: `E2ECat-${Date.now()}` },
      });
      expect(categoryRes.status()).toBe(201);
      categoryId = (await categoryRes.json())._id;

      const productRes = await request.post(`${API_URL}/products`, {
        headers: { Authorization: `Bearer ${adminToken}` },
        data: {
          name: 'E2E Classic Jacket',
          brand: 'NovaWear',
          quantity: 20,
          categoryId,
          description: 'End-to-end Playwright verified product with live stock tracking.',
          price: 120,
          countInStock: 10,
        },
      });
      expect(productRes.status()).toBe(201);
      productId = (await productRes.json())._id;

      // 2. Register customer via API, then log in through the real Login UI
      const customerEmail = `e2echeckout_${Date.now()}@novamart.com`;
      const customerPassword = 'Password123';
      const registerRes = await request.post(`${API_URL}/users/register`, {
        data: {
          firstName: 'Checkout',
          lastName: 'Tester',
          email: customerEmail,
          password: customerPassword,
        },
      });
      expect(registerRes.status()).toBe(201);

      await page.goto('/page/account/login');
      await page.locator('#email').fill(customerEmail);
      await page.locator('#password').fill(customerPassword);
      await page.getByRole('button', { name: /login/i }).click();
      await page.waitForURL('**/');

      // 3. On Homepage, wait for the seeded product card and click Add to cart in UI
      const productCard = page
        .locator('.product-box', { hasText: 'E2E Classic Jacket' })
        .first();
      await expect(productCard).toBeVisible();
      await productCard.scrollIntoViewIfNeeded();
      await productCard.hover();
      const addToCartBtn = productCard.locator('button[title="Add to cart"]');
      await expect(addToCartBtn).toBeVisible();
      await addToCartBtn.click();

      // Verify item was persisted into CartContext localStorage via UI click
      await expect
        .poll(async () =>
          page.evaluate(() => JSON.parse(localStorage.getItem('cartList') || '[]').length)
        )
        .toBeGreaterThan(0);

      // 4. Navigate to Cart page, confirm product appears, and click Check Out
      await page.goto('/page/account/cart');
      await expect(page.locator('.cart-table')).toBeVisible();
      await page.locator('.cart-buttons a[href="/page/account/checkout"]').click();

      await page.waitForURL('**/page/account/checkout');
      await expect(page.getByText('Billing Details')).toBeVisible();

      // 5. Fill billing details matching CheckoutPage react-hook-form rules
      await page.locator('input[name="first_name"]').fill('Checkout');
      await page.locator('input[name="last_name"]').fill('Tester');
      await page.locator('input[name="phone"]').fill('12345678');
      await page.locator('input[name="email"]').fill(customerEmail);
      await page.locator('select[name="country"]').selectOption('Tunisia');
      await page.locator('input[name="address"]').fill('15 Avenue Habib Bourguiba');
      await page.locator('input[name="city"]').fill('Tunis');
      await page.locator('input[name="state"]').fill('Tunis');
      await page.locator('input[name="pincode"]').fill('1000');

      await page.locator('#payment-3').check();

      // 6. Submit order and verify backend 201 + redirect to order-success
      const orderPromise = page.waitForResponse(
        (res) => res.url().includes('/api/orders') && res.request().method() === 'POST'
      );

      await page.getByRole('button', { name: /place order/i }).click();

      const orderResponse = await orderPromise;
      expect(orderResponse.status()).toBe(201);
      const createdOrder = await orderResponse.json();
      orderId = createdOrder._id;
      expect(createdOrder.cartTotal).toBe(120); // 120 * 1 calculated server-side

      await page.waitForURL('**/page/order-success**');
      await expect(page.locator('h2', { hasText: /thank you/i })).toBeVisible();

      // 7. Verify stock decremented on backend (10 -> 9)
      const updatedProductRes = await request.get(`${API_URL}/products/${productId}`);
      const updatedProduct = await updatedProductRes.json();
      expect(updatedProduct.countInStock).toBe(9);
    } finally {
      // 8. Teardown: delete created E2E records so no stale test data remains
      if (adminToken) {
        if (orderId) {
          await request.delete(`${API_URL}/orders/${orderId}`, {
            headers: { Authorization: `Bearer ${adminToken}` },
          });
        }
        if (productId) {
          await request.delete(`${API_URL}/products/${productId}`, {
            headers: { Authorization: `Bearer ${adminToken}` },
          });
        }
        if (categoryId) {
          await request.delete(`${API_URL}/categories/${categoryId}`, {
            headers: { Authorization: `Bearer ${adminToken}` },
          });
        }
      }
    }
  });
});
