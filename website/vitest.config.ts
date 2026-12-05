// Vitest config: unit tests live next to the code they test, in plain Node (no browser needed).
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: { include: ['src/**/*.test.ts', 'scripts/**/*.test.mjs'], passWithNoTests: true },
});
