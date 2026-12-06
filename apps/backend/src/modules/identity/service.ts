import { randomInt, randomUUID } from 'node:crypto';
import type { Prisma, PrismaClient } from '../../generated/prisma/client.js';
import { equal, keyed, refreshToken, sha, signAccess, uuid, type IdentityConfig } from './crypto.js';

export class IdentityError extends Error {
  constructor(public status: number, public code: string, message: string) { super(message); }
}
export const denied = () => new IdentityError(401,'UNAUTHORIZED','Authentication required or invalid');
export const invalid = () => new IdentityError(400,'INVALID_INPUT','Invalid request');
export const forbidden = () => new IdentityError(403,'FORBIDDEN','Action not permitted');
export type Tx = Prisma.TransactionClient;
export const audit = (tx: Tx, actorRef: string, action: string, entityRef: string) => tx.auditEvent.create({data:{actorRef,action,entityRef}});
const deadline = (ms: number) => new Date(Date.now()+ms);
export const active = (s: {revokedAt: Date|null; expiresAt: Date; user: {disabled: boolean}}) => !s.revokedAt && s.expiresAt.getTime()>Date.now() && !s.user.disabled;
export async function lockedSession(tx: Tx, sid: string) {
  await tx.$queryRaw`SELECT id FROM "AuthSession" WHERE id=${sid}::uuid FOR UPDATE`;
  return tx.authSession.findUnique({where:{id:sid},include:{user:true}});
}
export async function rateLimit(db: PrismaClient, c: IdentityConfig, scope: string, subject: string, max: number) {
  const key=keyed(c,'rate:'+scope,subject);
  const rows=await db.$queryRaw<{count:number}[]>`
    INSERT INTO "AuthRateBucket" ("key","count","expiresAt") VALUES (${key},1,CURRENT_TIMESTAMP+INTERVAL '10 minutes')
    ON CONFLICT ("key") DO UPDATE SET "count"=CASE WHEN "AuthRateBucket"."expiresAt"<=CURRENT_TIMESTAMP THEN 1 ELSE LEAST("AuthRateBucket"."count"+1,1000000) END,
    "expiresAt"=CASE WHEN "AuthRateBucket"."expiresAt"<=CURRENT_TIMESTAMP THEN CURRENT_TIMESTAMP+INTERVAL '10 minutes' ELSE "AuthRateBucket"."expiresAt" END RETURNING "count"`;
  if (rows[0].count>max) throw new IdentityError(429,'RATE_LIMITED','Too many attempts; try again later');
}
export async function issueChallenge(tx: Tx, c: IdentityConfig, userId: string, purpose: 'LOGIN'|'REAUTH', sessionId?: string) {
  if (!c.demoMfa) throw new IdentityError(503,'MFA_UNAVAILABLE','MFA delivery not configured');
  const id=randomUUID(), code=String(randomInt(0,1000000)).padStart(6,'0');
  const expiresAt=deadline(5*60000);
  await tx.mfaChallenge.create({data:{id,userId,sessionId,purpose,codeHash:keyed(c,'otp',id+':'+code),expiresAt}});
  await audit(tx,userId,'MFA_CHALLENGE_ISSUED',id);
  return {challengeId:id,expiresAt,simulationCode:code,simulation:true};
}
export async function tokens(tx: Tx, c: IdentityConfig, session: {id:string; userId:string; expiresAt:Date}) {
  const refresh=refreshToken();
  await tx.refreshCredential.create({data:{sessionId:session.id,tokenHash:sha(refresh)}});
  return {accessToken:signAccess(c,session.userId,session.id,session.expiresAt),refreshToken:refresh,tokenType:'Bearer',expiresIn:Math.max(0,Math.min(300,Math.floor(session.expiresAt.getTime()/1000)-Math.floor(Date.now()/1000)))};
}
export async function verifyChallenge(tx: Tx, c: IdentityConfig, id: string, code: string, purpose: 'LOGIN'|'REAUTH', userId?: string, sessionId?: string) {
  // REAUTH always locks session first to serialize against refresh and revocation.
  const session=sessionId?await lockedSession(tx,sessionId):null;
  if (purpose==='REAUTH' && (!session || !active(session) || session.userId!==userId)) return null;
  await tx.$queryRaw`SELECT id FROM "MfaChallenge" WHERE id=${id}::uuid FOR UPDATE`;
  const ch=await tx.mfaChallenge.findUnique({where:{id},include:{user:true}});
  if (!ch||ch.purpose!==purpose||ch.sessionId!==(sessionId??null)||(userId&&ch.userId!==userId)||ch.user.disabled||ch.consumedAt||ch.attempts>=5||ch.expiresAt.getTime()<=Date.now()) return null;
  if (!equal(ch.codeHash,keyed(c,'otp',id+':'+code))) {
    await tx.mfaChallenge.update({where:{id},data:{attempts:{increment:1}}});
    await audit(tx,ch.userId,'MFA_REJECTED',id);
    return null; // commit the failed attempt, not an exception
  }
  await tx.mfaChallenge.update({where:{id},data:{consumedAt:new Date()}});
  await audit(tx,ch.userId,'MFA_VERIFIED',id);
  if (session) {
    const until=new Date(Math.min(Date.now()+5*60000,session.expiresAt.getTime()));
    await tx.authSession.update({where:{id:session.id},data:{reauthenticatedUntil:until}});
    await audit(tx,ch.userId,'SESSION_REAUTHENTICATED',session.id);
    return {reauthenticatedUntil:until};
  }
  const created=await tx.authSession.create({data:{userId:ch.userId,expiresAt:deadline(7*24*3600000)}});
  await audit(tx,ch.userId,'SESSION_CREATED',created.id);
  return tokens(tx,c,created);
}
export async function rotate(db: PrismaClient, c: IdentityConfig, raw: string) {
  if (!/^[A-Za-z0-9_-]{43}$/.test(raw)) return null;
  return db.$transaction(async tx=>{
    const hash=sha(raw);
    const first=await tx.refreshCredential.findUnique({where:{tokenHash:hash}});
    if (!first) return null;
    const session=await lockedSession(tx,first.sessionId);
    if (!session||!active(session)) return null;
    const old=await tx.refreshCredential.findUnique({where:{tokenHash:hash}});
    if (!old) return null;
    if (old.usedAt) {
      await tx.authSession.update({where:{id:session.id},data:{revokedAt:new Date(),reauthenticatedUntil:null}});
      await audit(tx,session.userId,'REFRESH_REPLAY_REVOKED',session.id);
      return null; // commit revocation before returning 401
    }
    await tx.refreshCredential.update({where:{id:old.id},data:{usedAt:new Date()}});
    await audit(tx,session.userId,'REFRESH_ROTATED',session.id);
    return tokens(tx,c,session);
  });
}
export type TransferIntent={intentId:string; sourceWalletId:string; destinationWalletId:string; currency:string; amountMinor:string};
export function parseIntent(value: unknown): TransferIntent {
  if (!value||typeof value!=='object'||Array.isArray(value)) throw invalid();
  const x=value as Record<string,unknown>;
  if (Object.keys(x).sort().join(',')!=='amountMinor,currency,destinationWalletId,intentId,sourceWalletId'||!uuid(x.intentId)||!uuid(x.sourceWalletId)||!uuid(x.destinationWalletId)||x.sourceWalletId.toLowerCase()===x.destinationWalletId.toLowerCase()||typeof x.currency!=='string'||!/^[A-Z]{3}$/.test(x.currency)||typeof x.amountMinor!=='string'||!/^[1-9][0-9]{0,18}$/.test(x.amountMinor)||BigInt(x.amountMinor)>9223372036854775807n) throw invalid();
  return {intentId:x.intentId.toLowerCase(),sourceWalletId:x.sourceWalletId.toLowerCase(),destinationWalletId:x.destinationWalletId.toLowerCase(),currency:x.currency,amountMinor:x.amountMinor};
}
export const intentHash = (i: TransferIntent) => sha(JSON.stringify(['transfer:v1',i.intentId,i.sourceWalletId,i.destinationWalletId,i.currency,i.amountMinor]));
async function checkWallets(tx: Tx, customerId: string, i: TransferIntent) {
  const source=await tx.wallet.findFirst({where:{id:i.sourceWalletId,customerId,currency:i.currency},select:{id:true}});
  if (!source) throw new IdentityError(404,'NOT_FOUND','Wallet not found');
  const destination=await tx.wallet.findFirst({where:{id:i.destinationWalletId,currency:i.currency},select:{id:true}});
  if (!destination) throw new IdentityError(404,'NOT_FOUND','Wallet not found');
}
export async function createConfirmation(tx: Tx, userId: string, sessionId: string, intent: TransferIntent) {
  const s=await lockedSession(tx,sessionId);
  if (!s||!active(s)||s.userId!==userId) throw denied();
  if (s.user.role!=='CUSTOMER'||!s.user.customerId) throw forbidden();
  if (!s.reauthenticatedUntil||s.reauthenticatedUntil.getTime()<=Date.now()) throw new IdentityError(403,'REAUTH_REQUIRED','Recent password and MFA confirmation required');
  await checkWallets(tx,s.user.customerId,intent);
  const expiresAt=new Date(Math.min(Date.now()+120000,s.reauthenticatedUntil.getTime(),s.expiresAt.getTime()));
  const confirmation=await tx.transferConfirmation.create({data:{sessionId,intentHash:intentHash(intent),expiresAt}});
  await audit(tx,userId,'TRANSFER_CONFIRMATION_ISSUED',confirmation.id);
  return {confirmationId:confirmation.id,expiresAt};
}
// Call inside the SAME database transaction as future transfer posting. No public debit endpoint in Phase 4.
export async function consumeTransferConfirmation(tx: Tx, userId: string, sessionId: string, confirmationId: string, input: TransferIntent) {
  const intent=parseIntent(input);
  if (!uuid(confirmationId)) throw invalid();
  const s=await lockedSession(tx,sessionId);
  if (!s||!active(s)||s.userId!==userId) throw denied();
  if (s.user.role!=='CUSTOMER'||!s.user.customerId) throw forbidden();
  if (!s.reauthenticatedUntil||s.reauthenticatedUntil.getTime()<=Date.now()) throw new IdentityError(403,'REAUTH_REQUIRED','Recent password and MFA confirmation required');
  await checkWallets(tx,s.user.customerId,intent);
  const result=await tx.transferConfirmation.updateMany({where:{id:confirmationId,sessionId,intentHash:intentHash(intent),consumedAt:null,expiresAt:{gt:new Date()}},data:{consumedAt:new Date()}});
  if (result.count!==1) throw new IdentityError(403,'CONFIRMATION_INVALID','Confirmation expired, used or mismatched');
  await audit(tx,userId,'TRANSFER_CONFIRMATION_CONSUMED',confirmationId);
}
