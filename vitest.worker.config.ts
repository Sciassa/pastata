import { defineConfig } from 'vitest/config';

/** Test dell'API (Worker + D1 + KV di miniflare). Ambiente Node: niente browser, niente jsdom. */
export default defineConfig({
  test: {
    environment: 'node',
    include: ['worker/**/*.test.ts'],
    testTimeout: 30_000,
    hookTimeout: 60_000,
    fileParallelism: false,
  },
});
