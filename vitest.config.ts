import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['apps/**/src/**/*.test.{ts,tsx}', 'packages/**/src/**/*.test.{ts,tsx}'],
    environment: 'node',
    env: {
      ALLOW_DEMO_LOGIN: 'true',
    },
    testTimeout: 30000,
    maxWorkers: 3,
  },
});
