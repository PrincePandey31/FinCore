import { createHmac, timingSafeEqual } from 'node:crypto';

export type Outcome = 'SETTLED' | 'FAILED';
export type ProviderEvent = { eventId: string; paymentId: string; outcome: Outcome; timestamp: number };
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export function parseEvent(value: unknown): ProviderEvent {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid provider event');
  const e = value as Record<string, unknown>;
  if (Object.keys(e).sort().join(',') !== 'eventId,outcome,paymentId,timestamp' ||
      typeof e.eventId !== 'string' || !uuid.test(e.eventId) || typeof e.paymentId !== 'string' || !uuid.test(e.paymentId) ||
      (e.outcome !== 'SETTLED' && e.outcome !== 'FAILED') || typeof e.timestamp !== 'number' || !Number.isSafeInteger(e.timestamp) || e.timestamp <= 0) throw new Error('Invalid provider event');
  return { eventId: e.eventId, paymentId: e.paymentId, outcome: e.outcome, timestamp: e.timestamp };
}
export function providerKey(secret: Buffer) {
  return createHmac('sha256', secret).update('fincore:simulated-provider:v1').digest();
}
export function signEvent(key: Buffer, input: ProviderEvent) {
  const e = parseEvent(input);
  return createHmac('sha256', key).update(JSON.stringify(['fincore-payment-v1', e.eventId, e.paymentId, e.outcome, e.timestamp])).digest('hex');
}
export function verifyEvent(key: Buffer, input: unknown, signature: unknown, now = Math.floor(Date.now()/1000)) {
  const e = parseEvent(input);
  if (Math.abs(now-e.timestamp)>300 || typeof signature !== 'string' || !/^[0-9a-f]{64}$/.test(signature) || !timingSafeEqual(Buffer.from(signature,'hex'),Buffer.from(signEvent(key,e),'hex'))) throw new Error('Invalid or expired provider signature');
  return e;
}
export function canSettle(role: string) { return role === 'FINANCE_ADMIN' || role === 'PLATFORM_ADMIN'; }
export function transition(state: 'PENDING' | Outcome, outcome: Outcome) {
  if (state === 'PENDING') return 'APPLY';
  return state === outcome ? 'REPLAY' : 'CONFLICT';
}
