import 'dotenv/config';
import { randomBytes,randomUUID } from 'node:crypto';
import { beforeAll,afterAll,describe,it,expect } from 'vitest';
import request from 'supertest';
import { prisma } from '../src/config/database.js';
import { createApp } from '../src/app.js';
import { createIdentityRouter } from '../src/modules/identity/routes.js';
import { hashPassword,signAccess } from '../src/modules/identity/crypto.js';
import { postLedger } from '../src/modules/ledger/posting.js';
import { decideInTransaction } from '../src/modules/dispute/service.js';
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
 if(rows[0]?.name!=='fincore_dispute_test') throw new Error('Refusing writes outside fincore_dispute_test');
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

const reason='Service not provided';
const resolution='Reviewed synthetic payment';
const open=(a:Actor,paymentId:string,text=reason)=>api.post(base+'/disputes').set('Authorization',auth(a)).send({paymentId,reason:text});
const decide=(a:Actor,disputeId:string,decision='REFUND',text=resolution)=>api.post(base+'/operations/disputes/'+disputeId+'/decision').set('Authorization',auth(a)).send({decision,resolution:text});
async function settled(){const a=await fixture(1000n),b=await fixture();const {p}=await reserve(a,b);const r=await webhook(event(p.id));expect(r.status,r.text).toBe(200);return {a,b,p:r.body.data};}
async function opened(){const x=await settled();const r=await open(x.a,x.p.id);expect(r.status,r.text).toBe(201);return {...x,d:r.body.data,admin:await staff('FINANCE_ADMIN')};}
describe('dispute and reconciliation',()=>{
 it('opens an owned settled payment without moving money',async()=>{const {a,b,p,d}=await opened();expect(d.state).toBe('OPEN');expect(d.amountMinor).toBe('250');expect(await balance(a,a.walletId)).toBe('750');expect(await balance(b,b.walletId)).toBe('250');expect((await api.get(base+'/disputes').set('Authorization',auth(a))).body.data.some((x:{id:string})=>x.id===d.id)).toBe(true);expect((await api.get(base+'/disputes/eligible').set('Authorization',auth(a))).body.data.some((x:{id:string})=>x.id===p.id)).toBe(false);});
 it('rejects another customer, pending payments and anonymous requests',async()=>{const a=await fixture(1000n),b=await fixture();const {p}=await reserve(a,b);expect((await open(a,p.id)).status).toBe(409);expect((await open(b,p.id)).status).toBe(404);expect((await api.post(base+'/disputes').send({paymentId:p.id,reason})).status).toBe(401);});
 it('replays identical dispute and rejects changed reason',async()=>{const {a,p,d}=await opened();const r=await open(a,p.id);expect(r.status).toBe(200);expect(r.body.data.id).toBe(d.id);expect((await open(a,p.id,'Another issue')).status).toBe(409);});
 it('refunds exactly once and preserves original transaction',async()=>{const {a,b,p,d,admin}=await opened();const r=await decide(admin,d.id);expect(r.status,r.text).toBe(200);expect(r.body.data.state).toBe('REFUNDED');const t=await prisma.ledgerTransaction.findUniqueOrThrow({where:{id:r.body.data.refundTransactionId},include:{entries:true}});expect(t.reversalOfId).toBe(p.transactionId);expect(t.entries).toHaveLength(2);expect((await prisma.payment.findUniqueOrThrow({where:{id:p.id}})).state).toBe('SETTLED');expect(await balance(a,a.walletId)).toBe('1000');expect(await balance(b,b.walletId)).toBe('0');expect((await decide(admin,d.id)).body.replayed).toBe(true);expect((await decide(admin,d.id,'REJECT')).status).toBe(409);expect(await prisma.auditEvent.count({where:{action:'REFUND_POSTED',entityRef:t.id}})).toBe(1);});
 it('declines without moving funds',async()=>{const {a,b,d,admin}=await opened();const r=await decide(admin,d.id,'REJECT');expect(r.status,r.text).toBe(200);expect(r.body.data).toMatchObject({state:'REJECTED',refundTransactionId:null});expect(await balance(a,a.walletId)).toBe('750');expect(await balance(b,b.walletId)).toBe('250');expect((await decide(admin,d.id)).status).toBe(409);});
 it('does not spend recipient reserved funds',async()=>{const {a,b,d,admin}=await opened();const c=await fixture();await reserve(b,c,'200');const r=await decide(admin,d.id);expect(r.status,r.text).toBe(409);expect((await prisma.dispute.findUniqueOrThrow({where:{id:d.id}})).state).toBe('OPEN');expect(await balance(a,a.walletId)).toBe('750');expect(await balance(b,b.walletId)).toBe('50');});
 it('concurrent approvals create a single reversal',async()=>{const {p,d,admin}=await opened();const other=await staff('FINANCE_ADMIN');const rr=await Promise.all([decide(admin,d.id),decide(other,d.id)]);expect(rr.map(r=>r.status)).toEqual([200,200]);expect(rr.map(r=>r.body.replayed).sort()).toEqual([false,true]);expect(await prisma.ledgerTransaction.count({where:{reversalOfId:p.transactionId}})).toBe(1);});
 it('refund and outgoing reservation compete for the same funds',async()=>{const {b,d,admin}=await opened();const c=await fixture();const x=await confirm(b,intent(b,c,'250'));const rr=await Promise.all([decide(admin,d.id),send(b,x)]);expect(rr.map(r=>r.status).sort()).toEqual(rr[0].status===200?[200,409]:[201,409]);expect(await balance(b,b.walletId)).toBe('0');});
 it('rolls back reversal and audit if approval transaction fails',async()=>{const {d,p,admin}=await opened();const actor={id:admin.sid,userId:admin.userId,user:{role:'FINANCE_ADMIN',customerId:null}};await expect(prisma.$transaction(async tx=>{await decideInTransaction(tx,actor,d.id,'REFUND',resolution);throw new Error('injected');})).rejects.toThrow('injected');expect(await prisma.ledgerTransaction.count({where:{reversalOfId:p.transactionId}})).toBe(0);expect((await prisma.dispute.findUniqueOrThrow({where:{id:d.id}})).state).toBe('OPEN');});
 it('database rejects fake refunds and terminal edits',async()=>{const {d,admin,p}=await opened();await expect(prisma.dispute.update({where:{id:d.id},data:{state:'REFUNDED',resolution,reviewedBy:admin.userId,resolvedAt:new Date(),refundTransactionId:p.transactionId}})).rejects.toThrow();expect((await decide(admin,d.id,'REJECT')).status).toBe(200);await expect(prisma.dispute.update({where:{id:d.id},data:{reason:'Changed reason'}})).rejects.toThrow();});
 it('requires staff access and compares independent statement',async()=>{const {a,p,d,admin}=await opened();expect((await decide(a,d.id)).status).toBe(403);const ops=await staff('OPERATIONS_ANALYST');expect((await api.get(base+'/operations/reconciliation').set('Authorization',auth(ops))).status).toBe(403);const statement=[{paymentId:p.id,state:'SETTLED',currency:'INR',amountMinor:'251',providerReference:'sim:'+p.id}];const r=await api.post(base+'/operations/reconciliation/statement').set('Authorization',auth(admin)).send({rows:statement});expect(r.status,r.text).toBe(200);expect(r.body.data[0].issues).toEqual(['PROVIDER_AMOUNT_MISMATCH']);});
 it('reconciliation returns bounded pages with no financial changes',async()=>{const {a,p,admin}=await opened();const r=await api.get(base+'/operations/reconciliation?limit=1').set('Authorization',auth(admin));expect(r.status,r.text).toBe(200);expect(r.body.data).toHaveLength(1);expect(await balance(a,a.walletId)).toBe('750');expect((await api.get(base+'/operations/reconciliation?limit=101').set('Authorization',auth(admin))).status).toBe(400);});
});
