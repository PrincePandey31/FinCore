export const integrationFiles = {
  infra: 'infrastructure.integration.test.ts',
  ledger: 'ledger.integration.test.ts',
  identity: 'identity.integration.test.ts',
  wallet: 'wallet.integration.test.ts',
  transfer: 'transfer.integration.test.ts',
  risk: 'risk.integration.test.ts',
  payment: 'payment.integration.test.ts',
  dispute: 'dispute.integration.test.ts',
  integrity: 'integrity.integration.test.ts',
} as const;

export type TestSuite = keyof typeof integrationFiles;

export function testDatabase(value: string | undefined) {
  const message = 'Integration tests require an explicit local fincore_*_test DATABASE_URL on port 5433. Use scripts/test-isolated.ps1.';
  if (!value) throw new Error(message);
  let url: URL;
  try { url = new URL(value); } catch { throw new Error(message); }
  if (!['postgres:', 'postgresql:'].includes(url.protocol) || !['127.0.0.1', 'localhost'].includes(url.hostname) || url.port !== '5433' || !url.username || !url.password || url.hash || (url.search && url.search !== '?schema=public')) throw new Error(message);
  const match = /^\/fincore_([a-z]+)_test$/.exec(url.pathname);
  if (!match || !Object.hasOwn(integrationFiles, match[1])) throw new Error(message);
  const suite = match[1] as TestSuite;
  return { suite, name: url.pathname.slice(1), file: `tests/${integrationFiles[suite]}` };
}

export function assertLocalRedis(value: string | undefined) {
  const url = new URL(value ?? 'redis://127.0.0.1:6379');
  if (url.protocol !== 'redis:' || !['127.0.0.1', 'localhost'].includes(url.hostname) || url.port !== '6379' || !['', '/', '/0'].includes(url.pathname) || url.search || url.hash) throw new Error('Infrastructure tests require local Redis on port 6379, database 0.');
}
