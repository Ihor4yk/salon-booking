import { defineConfig } from '@playwright/test';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const backendDirectory = dirname(fileURLToPath(import.meta.url));
const frontendDirectory = resolve(backendDirectory, '..', 'frontend');
const e2eSalonId = '90000000-0000-4000-8000-000000000001';

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  workers: 1,
  reporter: 'list',
  use: {
    baseURL: 'http://127.0.0.1:3000',
    browserName: 'chromium',
    headless: true,
  },
  webServer: [
    {
      command: 'pnpm exec tsx src/server.ts',
      cwd: backendDirectory,
      env: {
        PORT: '3001',
      },
      url: 'http://127.0.0.1:3001/health',
      reuseExistingServer: false,
      stdout: 'pipe',
      timeout: 120_000,
    },
    {
      command: 'pnpm exec vite --host 127.0.0.1 --port 3000 --strictPort',
      cwd: frontendDirectory,
      env: {
        VITE_SALON_ID: e2eSalonId,
      },
      url: 'http://127.0.0.1:3000',
      reuseExistingServer: false,
      timeout: 120_000,
    },
  ],
});
