import { test, expect } from '@playwright/test';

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

  test('Authenticated customer completes checkout and places a real order', async ({ page, request }) => {
    // 1. Login as seeded admin via API to ensure a real product exists in MongoDB
    const adminLoginRes = await request.post(`${API_URL}/users/login`, {
      data: {
        email: process.env.ADMIN_EMAIL || 'admin@novamart.com',
        password: process.env.ADMIN_PASSWORD || 'Admin@12345',
      },
    });
    expect(adminLoginRes.ok()).toBeTruthy();
    const adminData = await adminLoginRes.json();

    const categoryRes = await request.post(`${API_URL}/categories`, {
      headers: { Authorization: `Bearer ${adminData.token}` },
      data: { name: `E2ECat-${Date.now()}` },
    });
    expect(categoryRes.status()).toBe(201);
    const category = await categoryRes.json();

    const productRes = await request.post(`${API_URL}/products`, {
      headers: { Authorization: `Bearer ${adminData.token}` },
      data: {
        name: 'E2E Classic Jacket',
        brand: 'NovaWear',
        quantity: 20,
        categoryId: category._id,
        description: 'End-to-end Playwright verified product with live stock tracking.',
        price: 120,
        countInStock: 10,
      },
    });
    expect(productRes.status()).toBe(201);
    const product = await productRes.json();

    // 2. Register a customer via API
    const customerEmail = `e2echeckout_${Date.now()}@novamart.com`;
    const registerRes = await request.post(`${API_URL}/users/register`, {
      data: {
        firstName: 'Checkout',
        lastName: 'Tester',
        email: customerEmail,
        password: 'Password123',
      },
    });
    expect(registerRes.status()).toBe(201);
    const customerData = await registerRes.json();

    // 3. Seed authenticated session & cart in browser before visiting checkout
    await page.addInitScript(
      ({ user, cartItem }) => {
        localStorage.setItem('user', JSON.stringify(user));
        localStorage.setItem('cartList', JSON.stringify([cartItem]));
      },
      {
        user: customerData,
        cartItem: {
          _id: product._id,
          id: product._id,
          title: product.name,
          price: product.price,
          qty: 2,
          total: product.price * 2,
          images: [{ src: '/assets/images/placeholder.png' }],
        },
      }
    );

    await page.goto('/page/account/checkout');

    await expect(page.getByText('Billing Details')).toBeVisible();

    // 4. Fill billing details matching CheckoutPage react-hook-form rules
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

    // 5. Submit order and verify backend 201 + redirect to order-success
    const orderPromise = page.waitForResponse(
      (res) => res.url().includes('/api/orders') && res.request().method() === 'POST'
    );

    await page.getByRole('button', { name: /place order/i }).click();

    const orderResponse = await orderPromise;
    expect(orderResponse.status()).toBe(201);
    const createdOrder = await orderResponse.json();
    expect(createdOrder.cartTotal).toBe(240); // 120 * 2 calculated server-side

    await page.waitForURL('**/page/order-success**');
    await expect(page.locator('h2', { hasText: /thank you/i })).toBeVisible();

    // 6. Verify stock decremented on backend (10 -> 8)
    const updatedProductRes = await request.get(`${API_URL}/products/${product._id}`);
    const updatedProduct = await updatedProductRes.json();
    expect(updatedProduct.countInStock).toBe(8);
  });
});
