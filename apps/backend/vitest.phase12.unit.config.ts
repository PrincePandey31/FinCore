import { defineConfig } from 'vitest/config';
export default defineConfig({test:{include:['tests/app.test.ts','tests/*.unit.test.ts'],testTimeout:30000,hookTimeout:30000}});
