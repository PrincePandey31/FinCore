import { createHash, createHmac, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';

export type IdentityConfig = { secret: Buffer; demoMfa: boolean };
export function loadIdentityConfig(): IdentityConfig {
  const value = process.env.AUTH_SECRET ?? '';
  if (!/^[0-9a-f]{64}$/i.test(value)) throw new Error('AUTH_SECRET must be 32 random bytes encoded as hex');
  const demoMfa = process.env.AUTH_SIMULATED_MFA === 'true';
  if (!demoMfa) throw new Error('Phase 4 requires explicit AUTH_SIMULATED_MFA=true for local simulation');
  if (process.env.NODE_ENV === 'production') throw new Error('Simulated MFA is prohibited in production');
  return { secret: Buffer.from(value, 'hex'), demoMfa };
}
export const uuid = (s: unknown): s is string => typeof s === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);
export const passwordOk = (s: unknown): s is string => typeof s === 'string' && s.length >= 12 && Buffer.byteLength(s) <= 128;
export const sha = (s: string) => createHash('sha256').update(s).digest('hex');
export const keyed = (c: IdentityConfig, domain: string, value: string) => createHmac('sha256', c.secret).update(domain + '\0' + value).digest('hex');
export const refreshToken = () => randomBytes(32).toString('base64url');
export function equal(a: string, b: string) { const x = Buffer.from(a), y = Buffer.from(b); return x.length === y.length && timingSafeEqual(x,y); }
function derive(password: string, salt: Buffer): Promise<Buffer> {
  return new Promise((resolve,reject)=>scrypt(password,salt,64,{N:32768,r:8,p:1,maxmem:64*1024*1024},(e,k)=>e?reject(e):resolve(k)));
}
export async function hashPassword(password: string) {
  if (!passwordOk(password)) throw new Error('Password must be at least 12 characters and at most 128 UTF-8 bytes');
  const salt = randomBytes(16);
  return `scrypt$${salt.toString('hex')}$${(await derive(password,salt)).toString('hex')}`;
}
export async function verifyPassword(password: string, stored?: string) {
  const match = /^scrypt\$([0-9a-f]{32})\$([0-9a-f]{128})$/.exec(stored ?? '');
  const candidate = await derive(password,Buffer.from(match?.[1] ?? '00'.repeat(16),'hex'));
  return !!match && timingSafeEqual(candidate,Buffer.from(match[2],'hex'));
}
const encode = (x: object) => Buffer.from(JSON.stringify(x)).toString('base64url');
const header = encode({alg:'HS256',typ:'JWT'});
export type Claims = { sub: string; sid: string; iss: 'fincore'; aud: 'fincore-api'; typ: 'access'; iat: number; exp: number };
function signature(c: IdentityConfig, value: string) { return createHmac('sha256', Buffer.from(keyed(c,'jwt-key','v1'),'hex')).update(value).digest('base64url'); }
export function signAccess(c: IdentityConfig, userId: string, sessionId: string, sessionExpiry: Date) {
  const iat = Math.floor(Date.now()/1000);
  const claims: Claims = {sub:userId,sid:sessionId,iss:'fincore',aud:'fincore-api',typ:'access',iat,exp:Math.min(iat+300,Math.floor(sessionExpiry.getTime()/1000))};
  const value = header+'.'+encode(claims);
  return value+'.'+signature(c,value);
}
export function verifyAccess(c: IdentityConfig, token: string): Claims | null {
  try {
    if (token.length>2048 || !/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(token)) return null;
    const [h,p,s] = token.split('.');
    if (h!==header || !equal(s,signature(c,h+'.'+p))) return null;
    const x = JSON.parse(Buffer.from(p,'base64url').toString('utf8')) as Claims;
    const now = Math.floor(Date.now()/1000);
    if (!uuid(x.sub)||!uuid(x.sid)||x.iss!=='fincore'||x.aud!=='fincore-api'||x.typ!=='access'||!Number.isInteger(x.iat)||!Number.isInteger(x.exp)||x.iat>now+5||x.exp<=now||x.exp<=x.iat||x.exp-x.iat>300) return null;
    return x;
  } catch { return null; }
}
