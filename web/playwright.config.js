import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  use: {
    baseURL: process.env.ACCESSCAMPUS_URL || 'http://127.0.0.1:8000',
    channel: process.env.ACCESSCAMPUS_BROWSER_CHANNEL || undefined,
    trace: 'retain-on-failure',
  },
  reporter: 'list',
});
