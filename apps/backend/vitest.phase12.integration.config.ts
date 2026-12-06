import { defineConfig } from 'vitest/config';
import { testDatabase, assertLocalRedis } from './tests/support/test-database.js';
const target = testDatabase(process.env.DATABASE_URL);
if (target.suite === 'infra') assertLocalRedis(process.env.REDIS_URL);
export default defineConfig({test:{include:[target.file],fileParallelism:false,globalSetup:['./tests/support/verify-database.ts'],testTimeout:90000,hookTimeout:60000}});
