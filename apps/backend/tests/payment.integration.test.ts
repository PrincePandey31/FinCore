import 'dotenv/config';
import { randomBytes,randomUUID } from 'node:crypto';
import { beforeAll,afterAll,describe,it,expect } from 'vitest';
import request from 'supertest';
import { prisma } from '../src/config/database.js';
import { createApp } from '../src/app.js';
import { createIdentityRouter } from '../src/modules/identity/routes.js';
import { hashPassword,signAccess } from '../src/modules/identity/crypto.js';
import { postLedger } from '../src/modules/ledger/posting.js';
import { applyInTransaction } from '../src/modules/payment/service.js';
import { providerKey, signEvent, type ProviderEvent } from '../src/modules/payment/provider.js';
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
function send(a:Actor,b:Body,key=b.intentId){return api.post(base+'/payments').set('Authorization',auth(a)).set('Idempotency-Key',key).send(b);}
async function balance(a:Actor,walletId:string){const r=await api.get(base+`/wallets/${walletId}/balance`).set('Authorization',auth(a));expect(r.status,r.text).toBe(200);return r.body.data.availableBalanceMinor as string;}
beforeAll(async()=>{
 const rows=await prisma.$queryRaw<{name:string}[]>`SELECT current_database() AS name`;
 if(rows[0]?.name!=='fincore_payment_test') throw new Error('Refusing writes outside fincore_payment_test');
 passwordHash=await hashPassword('Synthetic Transfer Test Password!');
 clearing=(await prisma.ledgerAccount.create({data:{currency:'INR',kind:'CLEARING_ASSET'}})).id;
});
afterAll(()=>prisma.$disconnect());

const key=providerKey(config.secret);
const event=(paymentId:string,outcome:'SETTLED'|'FAILED'='SETTLED'):ProviderEvent=>({eventId:randomUUID(),paymentId,outcome,timestamp:Math.floor(Date.now()/1000)});
const webhook=(e:ProviderEvent,signature=signEvent(key,e))=>api.post(base+'/webhooks/simulated-payments').set('X-Payment-Signature',signature).send(e);
async function reserve(a:Actor & {walletId:string},b:{walletId:string},amount='250') {
 const x=await confirm(a,intent(a,b,amount));
 const r=await send(a,x);expect(r.status,r.text).toBe(201);return {x,p:r.body.data};
}
async function funds(a:Actor,walletId:string) {const r=await api.get(base+`/wallets/${walletId}/balance`).set('Authorization',auth(a));expect(r.status,r.text).toBe(200);return r.body.data;}
async function staff(role:'FINANCE_ADMIN'|'OPERATIONS_ANALYST') {const u=await prisma.identityUser.create({data:{email:`staff-${randomUUID()}@test.invalid`,role,passwordHash}});return session(u.id);}
describe('provider payment lifecycle',()=>{
 it('reserves money without posting a ledger transaction',async()=>{const a=await fixture(1000n),b=await fixture();const {p}=await reserve(a,b);expect(p.state).toBe('PENDING');expect(p.transactionId).toBeNull();expect(await funds(a,a.walletId)).toMatchObject({ledgerBalanceMinor:'1000',reservedBalanceMinor:'250',availableBalanceMinor:'750'});expect(await balance(b,b.walletId)).toBe('0');});
 it('settles once with two equal entries and a captured hold',async()=>{const a=await fixture(1000n),b=await fixture();const {p}=await reserve(a,b);const e=event(p.id);const r=await webhook(e);expect(r.status,r.text).toBe(200);expect(r.body.data.state).toBe('SETTLED');const t=r.body.data.transactionId;expect(await prisma.ledgerEntry.count({where:{transactionId:t}})).toBe(2);expect(await prisma.settlement.findUnique({where:{transactionId:t}})).toMatchObject({state:'SETTLED',providerReference:'sim:'+p.id});expect(await funds(a,a.walletId)).toMatchObject({ledgerBalanceMinor:'750',reservedBalanceMinor:'0',availableBalanceMinor:'750'});expect(await balance(b,b.walletId)).toBe('250');expect((await webhook(e)).body.replayed).toBe(true);expect(await prisma.paymentEvent.count({where:{paymentId:p.id}})).toBe(1);});
 it('failure releases the entire hold without posting',async()=>{const a=await fixture(1000n),b=await fixture();const {p}=await reserve(a,b);const r=await webhook(event(p.id,'FAILED'));expect(r.status,r.text).toBe(200);expect(r.body.data).toMatchObject({state:'FAILED',transactionId:null});expect(await balance(a,a.walletId)).toBe('1000');expect(await balance(b,b.walletId)).toBe('0');expect((await prisma.hold.findUniqueOrThrow({where:{id:p.holdId}})).state).toBe('RELEASED');expect((await webhook(event(p.id))).status).toBe(409);});
 it('replays initiation and rejects cross-mode or modified intent',async()=>{const a=await fixture(1000n),b=await fixture();const {x,p}=await reserve(a,b);const r=await send(a,x);expect(r.status).toBe(200);expect(r.body.data.id).toBe(p.id);expect((await send(a,{...x,amountMinor:'251'})).status).toBe(409);expect((await api.post(base+'/transfers').set('Authorization',auth(a)).set('Idempotency-Key',x.intentId).send(x)).status).toBe(409);});
 it('rejects concurrent overspending across immediate and deferred payments',async()=>{const a=await fixture(1000n),b=await fixture(),c=await fixture(),other=await session(a.userId);const x=await confirm(a,intent(a,b,'700')),y=await confirm(other,intent(a,c,'700'));const rr=await Promise.all([send(a,x),api.post(base+'/transfers').set('Authorization',auth(other)).set('Idempotency-Key',y.intentId).send(y)]);expect(rr.map(r=>r.status).sort()).toEqual([201,409]);expect(await balance(a,a.walletId)).toBe('300');});
 it('rejects invalid signatures and conflicting terminal callbacks',async()=>{const a=await fixture(1000n),b=await fixture();const {p}=await reserve(a,b);const e=event(p.id);expect((await webhook(e,'0'.repeat(64))).status).toBe(401);expect((await webhook({...e,timestamp:e.timestamp-600})).status).toBe(401);const rr=await Promise.all([webhook(e),webhook(event(p.id,'FAILED'))]);expect(rr.map(r=>r.status).sort()).toEqual([200,409]);expect(await prisma.paymentEvent.count({where:{paymentId:p.id}})).toBe(1);});
 it('concurrent duplicate callbacks post exactly once',async()=>{const a=await fixture(1000n),b=await fixture();const {p}=await reserve(a,b);const e=event(p.id);const rr=await Promise.all([webhook(e),webhook(e)]);expect(rr.map(r=>r.status)).toEqual([200,200]);expect(rr.map(r=>r.body.replayed).sort()).toEqual([false,true]);expect(await balance(b,b.walletId)).toBe('250');});
 it('restricts payment ownership and simulator access',async()=>{const a=await fixture(1000n),b=await fixture();const {p}=await reserve(a,b);expect((await api.get(base+'/payments/'+p.id).set('Authorization',auth(b))).status).toBe(404);expect((await api.get(base+'/payments/'+p.id).set('Authorization',auth(a))).status).toBe(200);for(const u of [a,await staff('OPERATIONS_ANALYST')])expect((await api.post(base+'/operations/payments/'+p.id+'/simulate').set('Authorization',auth(u)).send({outcome:'SETTLED'})).status).toBe(403);const admin=await staff('FINANCE_ADMIN');expect((await api.post(base+'/operations/payments/'+p.id+'/simulate').set('Authorization',auth(admin)).send({outcome:'SETTLED'})).status).toBe(200);});
 it('rolls back provider event, posting and hold changes on injected failure',async()=>{const a=await fixture(1000n),b=await fixture();const {p}=await reserve(a,b);const e=event(p.id);await expect(prisma.$transaction(async tx=>{await applyInTransaction(tx,e);throw new Error('injected');})).rejects.toThrow('injected');expect((await prisma.payment.findUniqueOrThrow({where:{id:p.id}})).state).toBe('PENDING');expect(await prisma.paymentEvent.count({where:{paymentId:p.id}})).toBe(0);expect(await balance(a,a.walletId)).toBe('750');expect(await balance(b,b.walletId)).toBe('0');expect((await webhook(e)).status).toBe(200);});
 it('database rejects independent hold release and terminal mutation',async()=>{const a=await fixture(1000n),b=await fixture();const {p}=await reserve(a,b);await expect(prisma.hold.update({where:{id:p.holdId},data:{state:'RELEASED'}})).rejects.toThrow();expect((await webhook(event(p.id))).status).toBe(200);await expect(prisma.payment.update({where:{id:p.id},data:{state:'FAILED',transactionId:null}})).rejects.toThrow();});
 it('concurrent initiation requests share one reservation',async()=>{const a=await fixture(1000n),b=await fixture(),other=await session(a.userId);const i=intent(a,b,'250'),x=await confirm(a,i),y=await confirm(other,i);const rr=await Promise.all([send(a,x),send(other,y)]);expect(rr.map(r=>r.status).sort()).toEqual([200,201]);expect(rr[0].body.data.id).toBe(rr[1].body.data.id);expect(await funds(a,a.walletId)).toMatchObject({reservedBalanceMinor:'250',availableBalanceMinor:'750'});});
 it('rejects reusing a signed event ID for another payment',async()=>{const a=await fixture(1000n),b=await fixture();const first=await reserve(a,b),second=await reserve(a,b);const e=event(first.p.id);expect((await webhook(e)).status).toBe(200);expect((await webhook({...e,paymentId:second.p.id})).status).toBe(409);expect((await prisma.payment.findUniqueOrThrow({where:{id:second.p.id}})).state).toBe('PENDING');});

});
