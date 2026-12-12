import { defineConfig, devices } from '@playwright/test';

/**
 * Backends under test, as name=url pairs, e.g.
 *   BACKENDS="django=http://127.0.0.1:8001/api,gin=http://127.0.0.1:8002/api"
 * Each becomes its own Playwright project, so every contract test runs once per backend.
 */
const backends = (process.env.BACKENDS ?? 'django=http://127.0.0.1:8001/api')
  .split(',')
  .filter(Boolean)
  .map((pair: string) => {
    const [name, url] = pair.split('=');
    return { name, url };
  });

const chromium = process.env.CHROMIUM_PATH ? { launchOptions: { executablePath: process.env.CHROMIUM_PATH } } : {};

export default defineConfig({
  testDir: './tests',
  // One test at a time: several RealWorld backends use SQLite or development
  // servers that are not built for concurrent writes, and a lock error is not a
  // spec finding. Each test makes its own users, so order does not matter.
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: 0,                       // a failure is a finding; flakiness is measured separately
  workers: 1,
  timeout: 30_000,
  reporter: [
    ['list'],
    ['json', { outputFile: 'results/raw.json' }],
    ['html', { outputFolder: 'results/html', open: 'never' }],
  ],
  use: { trace: 'retain-on-failure', screenshot: 'only-on-failure', video: 'retain-on-failure' },
  projects: [
    ...backends.map(({ name, url }) => ({
      name: `api:${name}`,
      testDir: './tests/api',
      use: { baseURL: url.endsWith('/') ? url : url + '/', backend: name } as any,
    })),
    ...(process.env.FRONTEND_URL
      ? [{
          name: 'e2e:chromium',
          testDir: './tests/e2e',
          use: { ...devices['Desktop Chrome'], ...chromium, baseURL: process.env.FRONTEND_URL },
        }]
      : []),
  ],
});
