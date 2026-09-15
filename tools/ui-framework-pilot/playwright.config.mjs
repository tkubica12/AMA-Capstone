import { defineConfig } from '@playwright/test';
import path from 'node:path';
import { fixtureRoot } from './scripts/build.mjs';
export default defineConfig({
  testDir: './tests',
  testMatch: 'browser.spec.mjs',
  outputDir: process.env.PILOT_TEST_OUTPUT ?? './output/playwright',
  timeout: 300_000,
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [['list'], ['json', { outputFile: process.env.PILOT_TEST_REPORT ?? './output/playwright-results.json' }]],
  use: {
    channel: 'msedge',
    headless: true,
    viewport: { width: 1920, height: 1080 },
    deviceScaleFactor: 1,
    locale: 'en-US',
    timezoneId: 'UTC',
    colorScheme: 'dark',
    reducedMotion: 'no-preference',
    screenshot: 'only-on-failure',
    video: 'on',
    baseURL: 'http://127.0.0.1:4178',
    launchOptions: { args: ['--enable-webgl', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] },
  },
  webServer: {
    command: 'node scripts/server.mjs',
    url: 'http://127.0.0.1:4178',
    reuseExistingServer: false,
    timeout: 15_000,
    env: { PILOT_BUILD_ROOT: process.env.PILOT_BUILD_ROOT ?? path.join(fixtureRoot, 'output', 'build') },
  },
});
