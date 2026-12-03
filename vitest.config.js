import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globals: true,
    environment: 'node',
    include: ['tests/unit/**/*.test.js', 'tests/integration/**/*.test.js'],
    testTimeout: 15000,
    coverage: {
      provider: 'v8',
      reporter: ['text', 'lcov', 'json-summary'],
      reportsDirectory: './coverage',
      include: [
        'backend/app.js',
        'backend/controllers/**/*.js',
        'backend/middlewares/authMiddleware.js',
        'backend/middlewares/validate.js',
        'backend/models/**/*.{js,mjs}',
        'backend/routes/**/*.js',
        'backend/utils/**/*.{js,mjs}',
        'backend/validators/**/*.js',
        'frontend/services/api.js',
      ],
      exclude: [
        'backend/index.js',
        'backend/scripts/**',
      ],
      thresholds: {
        lines: 80,
        functions: 80,
        statements: 80,
        branches: 55,
      },
    },
  },
});
