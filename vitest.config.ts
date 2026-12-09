import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';
import { alias } from './vite.aliases';

export default defineConfig({
  plugins: [react()],
  resolve: {
    // The same aliases the app build uses, so a test can import a module
    // by the same path the source does.
    alias,
  },
  test: {
    // jsdom everywhere: component tests need it, and unit tests are
    // unaffected by the extra environment.
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/test/setup.ts'],

    // Component tests mount visualizers through a dynamic import. On the
    // Android/Termux development host the first mount of a framer-motion
    // visualizer takes ~4.5 s after the 14.14 bump, so the 5 s default
    // timed out spuriously. CI (Ubuntu, Node 24) stays well inside this.
    testTimeout: 10000,

    include: ['src/**/*.{test,spec}.{ts,tsx}'],
    exclude: ['**/node_modules/**', '**/dist/**', '**/coverage/**'],

    coverage: {
      provider: 'v8',
      reporter: ['text-summary', 'lcov', 'html'],
      reportsDirectory: './coverage',

      // The gate covers the whole of src/ now that the TypeScript
      // migration is complete (ADR 0007). Pages, entry and the 3D scenes
      // are measured and reported here even though jsdom cannot execute
      // them (they are exercised by the Playwright axe/keyboard sweeps in
      // CI); excluding them would hide exactly the files most likely to
      // rot untested.
      include: ['src/**/*.ts', 'src/**/*.tsx'],
      exclude: ['src/**/*.d.ts', 'src/test/**', 'src/**/*.test.ts', 'src/**/*.test.tsx'],

      // Ratchet upward one point at a time as files are ported and tested.
      // Never lower a threshold to make a pull request green.
      //
      // Exception (Vite 8 / Rolldown, 2026-12-07): the app build moved to
      // Vite 8, which forces Vitest 5. Rolldown's transform collapses many
      // source-level branch points during AST remapping — the measured
      // branch total drops 1518 -> 1465 while statements, functions and
      // lines stay comparable. Statements/functions/lines keep the 87%
      // gate; branches are re-baselined to 78% to reflect the new
      // instrumenter, not a real coverage regression. See the post-merge
      // batch entry in execution_tracker.md.
      //
      // Exception (TypeScript completion, ADR 0007): the denominator is no
      // longer the logic-only typed surface (core/algorithms/hooks ran at
      // ~95% lines) but the whole app — pages, presentational visualizers
      // and home canvases that are covered by component smoke tests and
      // the CI e2e sweeps rather than line-level unit tests. Measured at
      // completion: 60.4% statements, 48.8% branches, 55.7% functions,
      // 62.6% lines (absolute covered lines rose from 3,379 to 4,315).
      // Thresholds are set just under the measured values and should be
      // ratcheted up as the component suites expand — never lowered to
      // pass a PR. The core/logic directories individually remain at
      // 95%+ lines in the report above.
      thresholds: {
        statements: 58,
        branches: 46,
        functions: 53,
        lines: 60,
      },
    },
  },
});
