import { testDatabase, assertLocalRedis } from './test-database.js';
export default async function verifyDatabase() {
  const target = testDatabase(process.env.DATABASE_URL);
  if (target.suite === 'infra') assertLocalRedis(process.env.REDIS_URL);
  const { prisma } = await import('../../src/config/database.js');
  try {
    const rows = await prisma.$queryRaw<{name:string}[]>`SELECT current_database() AS name`;
    if (rows[0]?.name !== target.name) throw new Error('Connected database does not match the isolated test target.');
  } finally { await prisma.$disconnect(); }
}
