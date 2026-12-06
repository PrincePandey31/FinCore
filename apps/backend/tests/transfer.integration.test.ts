import 'dotenv/config';
import { randomBytes,randomUUID } from 'node:crypto';
import { beforeAll,afterAll,describe,it,expect } from 'vitest';
import request from 'supertest';
import { prisma } from '../src/config/database.js';
import { createApp } from '../src/app.js';
import { createIdentityRouter } from '../src/modules/identity/routes.js';
import { hashPassword,signAccess } from '../src/modules/identity/crypto.js';
import { postLedger } from '../src/modules/ledger/posting.js';
import { executeTransferInTransaction } from '../src/modules/transfer/service.js';
import { parseTransfer } from '../src/modules/transfer/validation.js';
const config={secret:randomBytes(32),demoMfa:true},up=async()=>true;
const api=request(createApp({database:up,redis:up},createIdentityRouter(prisma,config)));
const base='/api/v1';
let clearing:string,passwordHash:string;
async function session(userId:string,reauth=true){
 const s=await prisma.authSession.create({data:{userId,expiresAt:new Date(Date.now()+3600000),reauthenticatedUntil:reauth?new Date(Date.now()+300000):null}});
 return {sid:s.id,userId,token:signAccess(config,userId,s.id,s.expiresAt)};
}
async function fixture(funds=0n){
 const email=`transfer-${randomUUID()}@test.invalid`;
 const c=await prisma.customer.create({data:{email,name:'Synthetic transfer test'}});
 const u=await prisma.identityUser.create({data:{email,customerId:c.id,role:'CUSTOMER',passwordHash}});
 const w=await prisma.wallet.create({data:{customerId:c.id,currency:'INR'}});
 const a=await prisma.ledgerAccount.create({data:{walletId:w.id,currency:'INR',kind:'WALLET_LIABILITY'}});
 if(funds>0n)await postLedger({reference:'transfer-fixture:'+randomUUID(),currency:'INR',entries:[{accountId:clearing,side:'DEBIT',amountMinor:funds},{accountId:a.id,side:'CREDIT',amountMinor:funds}]});
 return {customerId:c.id,walletId:w.id,accountId:a.id,...await session(u.id)};
}
type Actor=Awaited<ReturnType<typeof session>>;
type Intent={intentId:string;sourceWalletId:string;destinationWalletId:string;currency:string;amountMinor:string};
const auth=(u:Actor)=>`Bearer ${u.token}`;
const intent=(a:{walletId:string},b:{walletId:string},amountMinor='100'):Intent=>({intentId:randomUUID(),sourceWalletId:a.walletId,destinationWalletId:b.walletId,currency:'INR',amountMinor});
async function confirm(a:Actor,i:Intent){const r=await api.post(base+'/transfers/confirmations').set('Authorization',auth(a)).send(i);expect(r.status,r.text).toBe(201);return {...i,confirmationId:r.body.data.confirmationId as string};}
type Body=Awaited<ReturnType<typeof confirm>>;
function send(a:Actor,b:Body,key=b.intentId){return api.post(base+'/transfers').set('Authorization',auth(a)).set('Idempotency-Key',key).send(b);}
async function balance(a:Actor,walletId:string){const r=await api.get(base+`/wallets/${walletId}/balance`).set('Authorization',auth(a));expect(r.status,r.text).toBe(200);return r.body.data.availableBalanceMinor as string;}
const scope=(a:{customerId:string})=>'transfer:v1:'+a.customerId;
const record=(a:{customerId:string},i:Intent)=>prisma.idempotencyRecord.findUnique({where:{scope_key:{scope:scope(a),key:i.intentId}}});
const confirmation=(b:Body)=>prisma.transferConfirmation.findUniqueOrThrow({where:{id:b.confirmationId}});
beforeAll(async()=>{
 const rows=await prisma.$queryRaw<{name:string}[]>`SELECT current_database() AS name`;
 if(rows[0]?.name!=='fincore_transfer_test') throw new Error('Refusing writes outside fincore_transfer_test');
 passwordHash=await hashPassword('Synthetic Transfer Test Password!');
 clearing=(await prisma.ledgerAccount.create({data:{currency:'INR',kind:'CLEARING_ASSET'}})).id;
});
afterAll(()=>prisma.$disconnect());
describe('atomic transfer API',()=>{
 it('posts two equal entries, updates both balances, and persists audit and receipt',async()=>{
  const a=await fixture(1000n),b=await fixture();const x=await confirm(a,intent(a,b,'250'));
  const r=await send(a,x);expect(r.status,r.text).toBe(201);expect(r.body.replayed).toBe(false);
  const t=r.body.data.transactionId;const entries=await prisma.ledgerEntry.findMany({where:{transactionId:t}});
  expect(entries).toHaveLength(2);expect(entries.find(e=>e.side==='DEBIT')).toMatchObject({accountId:a.accountId,amountMinor:250n});expect(entries.find(e=>e.side==='CREDIT')).toMatchObject({accountId:b.accountId,amountMinor:250n});
  expect(await balance(a,a.walletId)).toBe('750');expect(await balance(b,b.walletId)).toBe('250');expect((await record(a,x))?.resultRef).toBe(t);expect((await confirmation(x)).consumedAt).not.toBeNull();
  expect(await prisma.auditEvent.count({where:{actorRef:a.userId,action:'TRANSFER_POSTED',entityRef:t}})).toBe(1);
 });
 it('replays the committed result without another debit or fresh confirmation',async()=>{
  const a=await fixture(1000n),b=await fixture();const x=await confirm(a,intent(a,b));const first=await send(a,x);expect(first.status,first.text).toBe(201);
  const next=await send(a,x);expect(next.status,next.text).toBe(200);expect(next.body.replayed).toBe(true);expect(next.body.data).toEqual(first.body.data);expect(await balance(a,a.walletId)).toBe('900');
 });
 it('rejects changed payload for the same key and rejects a different key for the same intent',async()=>{
  const a=await fixture(1000n),b=await fixture();const x=await confirm(a,intent(a,b));expect((await send(a,x)).status).toBe(201);
  const changed=await send(a,{...x,amountMinor:'101'});expect(changed.status).toBe(409);expect(changed.body.error.code).toBe('IDEMPOTENCY_CONFLICT');expect((await send(a,x,randomUUID())).status).toBe(400);
 });
 it('rejects insufficient available funds including holds and rolls back the confirmation and key',async()=>{
  const a=await fixture(1000n),b=await fixture();await prisma.hold.create({data:{walletId:a.walletId,amountMinor:800n}});
  const x=await confirm(a,intent(a,b,'201'));const r=await send(a,x);expect(r.status,r.text).toBe(409);expect(r.body.error.code).toBe('INSUFFICIENT_FUNDS');expect(await record(a,x)).toBeNull();expect((await confirmation(x)).consumedAt).toBeNull();expect(await balance(a,a.walletId)).toBe('200');expect(await balance(b,b.walletId)).toBe('0');
 });
 it('permits exactly the available amount',async()=>{
  const a=await fixture(1000n),b=await fixture();await prisma.hold.create({data:{walletId:a.walletId,amountMinor:800n}});const x=await confirm(a,intent(a,b,'200'));expect((await send(a,x)).status).toBe(201);expect(await balance(a,a.walletId)).toBe('0');
 });
 it('rejects modified unposted intent and leaves original confirmation usable',async()=>{
  const a=await fixture(1000n),b=await fixture();const x=await confirm(a,intent(a,b));const r=await send(a,{...x,amountMinor:'101'});expect(r.status,r.text).toBe(403);expect(r.body.error.code).toBe('CONFIRMATION_INVALID');expect((await confirmation(x)).consumedAt).toBeNull();expect((await send(a,x)).status).toBe(201);
 });
 it('rejects another session confirmation, expired confirmation and revoked session',async()=>{
  const a=await fixture(1000n),b=await fixture();const x=await confirm(a,intent(a,b));const other=await session(a.userId);expect((await send(other,x)).status).toBe(403);
  // Move creation and expiry into the past together to satisfy Phase 4 lifetime constraints.
  await prisma.transferConfirmation.update({where:{id:x.confirmationId},data:{createdAt:new Date(Date.now()-180000),expiresAt:new Date(Date.now()-60000)}});
  expect((await send(a,x)).status).toBe(403);await prisma.authSession.update({where:{id:a.sid},data:{revokedAt:new Date(),reauthenticatedUntil:null}});expect((await send(a,x)).status).toBe(401);
 });
 it('rejects anonymous, foreign source and staff requests',async()=>{
  const a=await fixture(1000n),b=await fixture();const x=await confirm(a,intent(a,b));expect((await api.post(base+'/transfers').set('Idempotency-Key',x.intentId).send(x)).status).toBe(401);
  expect((await send(b,x)).status).toBe(404);
  const staff=await prisma.identityUser.create({data:{email:`staff-${randomUUID()}@test.invalid`,role:'OPERATIONS_ANALYST',passwordHash}});expect((await send(await session(staff.id),x)).status).toBe(403);
 });
 it('serializes concurrent duplicate requests from different sessions into one posting',async()=>{
  const a=await fixture(1000n),b=await fixture(),other=await session(a.userId);const i=intent(a,b);const x=await confirm(a,i),y=await confirm(other,i);
  const results=await Promise.all([send(a,x),send(other,y)]);expect(results.map(r=>r.status).sort()).toEqual([200,201]);expect(results[0].body.data.transactionId).toBe(results[1].body.data.transactionId);expect(await balance(a,a.walletId)).toBe('900');
 });
 it('prevents overspend from two sessions using different intents and destinations',async()=>{
  const a=await fixture(1000n),b=await fixture(),c=await fixture(),other=await session(a.userId);const x=await confirm(a,intent(a,b,'700')),y=await confirm(other,intent(a,c,'700'));
  const results=await Promise.all([send(a,x),send(other,y)]);expect(results.map(r=>r.status).sort()).toEqual([201,409]);expect(results.find(r=>r.status===409)?.body.error.code).toBe('INSUFFICIENT_FUNDS');expect(await balance(a,a.walletId)).toBe('300');expect(BigInt(await balance(b,b.walletId))+BigInt(await balance(c,c.walletId))).toBe(700n);
 });
 it('handles opposite direction concurrent transfers with consistent wallet lock order',async()=>{
  const a=await fixture(1000n),b=await fixture(1000n);const x=await confirm(a,intent(a,b,'250')),y=await confirm(b,intent(b,a,'150'));
  const results=await Promise.all([send(a,x),send(b,y)]);expect(results.map(r=>r.status)).toEqual([201,201]);expect(await balance(a,a.walletId)).toBe('900');expect(await balance(b,b.walletId)).toBe('1100');
 });
 it('rolls back all writes when failure is injected after posting but before commit',async()=>{
  const a=await fixture(1000n),b=await fixture();const x=await confirm(a,intent(a,b));let transactionId='';
  await expect(prisma.$transaction(async tx=>{const r=await executeTransferInTransaction(tx,{id:a.sid,userId:a.userId},parseTransfer(x,x.intentId));transactionId=r.data.transactionId;throw new Error('injected after posting');},{isolationLevel:'ReadCommitted'})).rejects.toThrow('injected after posting');
  expect(transactionId).not.toBe('');expect(await prisma.ledgerTransaction.findUnique({where:{id:transactionId}})).toBeNull();expect(await prisma.ledgerEntry.count({where:{transactionId}})).toBe(0);expect(await prisma.auditEvent.count({where:{entityRef:transactionId}})).toBe(0);expect(await record(a,x)).toBeNull();expect((await confirmation(x)).consumedAt).toBeNull();expect(await balance(a,a.walletId)).toBe('1000');expect((await send(a,x)).status).toBe(201);
 });
});
