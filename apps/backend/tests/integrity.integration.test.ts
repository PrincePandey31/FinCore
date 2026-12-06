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
import { executeTransferInTransaction } from '../src/modules/transfer/service.js';
import { parseTransfer } from '../src/modules/transfer/validation.js';
import { inspectPayment } from '../src/modules/dispute/reconciliation.js';
import { FinancialModel, seededRandom } from './support/financial-model.js';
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
 if(rows[0]?.name!=='fincore_integrity_test') throw new Error('Refusing writes outside fincore_integrity_test');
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

const transfer=(a:Actor,b:Body)=>api.post(base+'/transfers').set('Authorization',auth(a)).set('Idempotency-Key',b.intentId).send(b);
const actor=(a:Actor)=>({id:a.sid,userId:a.userId});
async function compare(model:FinancialModel, wallets:Awaited<ReturnType<typeof fixture>>[]) {
  model.assertInvariant();
  for(let i=0;i<wallets.length;i++){
    const w=wallets[i],actual=await funds(w,w.walletId),expected=model.snapshot(i);
    expect(actual).toMatchObject({ledgerBalanceMinor:expected.ledger.toString(),reservedBalanceMinor:expected.reserved.toString(),availableBalanceMinor:expected.available.toString()});
  }
}
const relations={hold:true,events:true,dispute:true,transaction:{include:{settlement:true,entries:{include:{account:true}},reversal:{include:{entries:{include:{account:true}}}}}}} as const;
async function reconcile(ids:string[]) {
  const rows=await prisma.payment.findMany({where:{id:{in:ids}},include:relations});
  expect(rows).toHaveLength(ids.length);
  for(const row of rows)expect(inspectPayment(row).issues,row.id).toEqual([]);
}

describe('cross-module financial integrity',()=>{
  it('runs a deterministic mixed workload and checks every balance against an independent model',async()=>{
    const seed=12026,next=seededRandom(seed),wallets=[await fixture(5000n),await fixture(5000n),await fixture(5000n)];
    const admin=await staff('FINANCE_ADMIN'),model=new FinancialModel([5000n,5000n,5000n]),payments:string[]=[];
    for(let i=0;i<24;i++){
      const from=next(3),to=(from+1+next(2))%3,amount=BigInt(next(200)+1),a=wallets[from],b=wallets[to];
      const body=await confirm(a,intent(a,b,amount.toString()));
      if(i%3===0){
        const r=await transfer(a,body);expect(r.status,`seed ${seed}, step ${i}: ${r.text}`).toBe(201);
        model.transfer(from,to,amount);
        const replay=await transfer(a,body);expect(replay.status,replay.text).toBe(200);expect(replay.body.replayed).toBe(true);
      }else{
        const r=await send(a,body);expect(r.status,r.text).toBe(201);const paymentId=r.body.data.id as string;payments.push(paymentId);
        model.reserve(paymentId,from,to,amount);await compare(model,wallets);
        const outcome=i%4===0?'FAILED':'SETTLED',e=event(paymentId,outcome);
        const done=await webhook(e);expect(done.status,done.text).toBe(200);model.complete(paymentId,outcome);
        expect((await webhook(e)).body.replayed).toBe(true);
        if(outcome==='SETTLED'&&i%5===0){
          const opened=await open(a,paymentId);expect(opened.status,opened.text).toBe(201);
          const refunded=await decide(admin,opened.body.data.id);expect(refunded.status,refunded.text).toBe(200);model.refund(paymentId);
          expect((await decide(admin,opened.body.data.id)).body.replayed).toBe(true);
        }
      }
      await compare(model,wallets);
    }
    await reconcile(payments);
    const accountIds=wallets.map(w=>w.accountId);
    const entries=await prisma.ledgerEntry.findMany({where:{accountId:{in:accountIds}},select:{transactionId:true}});
    const postings=await prisma.ledgerTransaction.findMany({where:{id:{in:[...new Set(entries.map(e=>e.transactionId))]}},include:{entries:true}});
    for(const posting of postings){
      expect(posting.state).toBe('POSTED');
      expect(posting.entries.reduce((sum,e)=>sum+(e.side==='DEBIT'?e.amountMinor:-e.amountMinor),0n)).toBe(0n);
      expect(posting.entries.every(e=>e.amountMinor>0n)).toBe(true);
    }
    console.info(`Mixed workload seed=${seed}, steps=24, postings=${postings.length}, payments=${payments.length}`);
  },90000);

  it('serializes eight competing immediate and deferred requests across independent sessions',async()=>{
    const a=await fixture(500n),b=await fixture();
    const actors=await Promise.all(Array.from({length:8},async()=>({...a,...await session(a.userId)})));
    const bodies=await Promise.all(actors.map(x=>confirm(x,intent(a,b,'100'))));
    const start=Date.now();
    const results=await Promise.all(actors.map((x,i)=>i%2===0?transfer(x,bodies[i]):send(x,bodies[i])));
    expect(results.filter(r=>r.status===201)).toHaveLength(5);
    expect(results.filter(r=>r.status===409)).toHaveLength(3);
    expect(await balance(a,a.walletId)).toBe('0');
    for(const [i,r] of results.entries())if(i%2===1&&r.status===201){const done=await webhook(event(r.body.data.id));expect(done.status,done.text).toBe(200);}
    expect(await balance(a,a.walletId)).toBe('0');expect(await balance(b,b.walletId)).toBe('500');
    console.info(`Eight competing requests: ${Date.now()-start} ms including settlement`);
  },60000);

  it('concurrent opposite-direction transfers conserve funds',async()=>{
    const a=await fixture(1000n),b=await fixture(1000n);
    const left=await confirm(a,intent(a,b,'120')),right=await confirm(b,intent(b,a,'80'));
    const results=await Promise.all([transfer(a,left),transfer(b,right)]);
    expect(results.map(r=>r.status)).toEqual([201,201]);expect(await balance(a,a.walletId)).toBe('960');expect(await balance(b,b.walletId)).toBe('1040');
  });

  it('concurrent signed settlement callbacks produce one posting and reject a conflicting outcome',async()=>{
    const a=await fixture(1000n),b=await fixture(),{p}=await reserve(a,b,'500'),e=event(p.id);
    const results=await Promise.all(Array.from({length:6},()=>webhook(e)));
    expect(results.every(r=>r.status===200)).toBe(true);expect(results.filter(r=>r.body.replayed===false)).toHaveLength(1);
    expect(await prisma.paymentEvent.count({where:{paymentId:p.id}})).toBe(1);
    expect((await webhook(event(p.id,'FAILED'))).status).toBe(409);
    expect(await balance(a,a.walletId)).toBe('500');expect(await balance(b,b.walletId)).toBe('500');await reconcile([p.id]);
  });

  it('rolls back a transfer, confirmation, idempotency and audit on injected failure',async()=>{
    const a=await fixture(1000n),b=await fixture(),body=await confirm(a,intent(a,b,'200'));
    const reference='transfer:v1:'+a.customerId+':'+body.intentId;
    let transactionId='';
    await expect(prisma.$transaction(async tx=>{
      const result=await executeTransferInTransaction(tx,actor(a),parseTransfer(body,body.intentId));transactionId=result.data.transactionId;
      throw new Error('injected rollback');
    })).rejects.toThrow('injected rollback');
    expect(await prisma.ledgerTransaction.count({where:{reference}})).toBe(0);
    expect(await prisma.idempotencyRecord.count({where:{scope:'transfer:v1:'+a.customerId,key:body.intentId}})).toBe(0);
    expect(await prisma.auditEvent.count({where:{entityRef:transactionId,action:'TRANSFER_POSTED'}})).toBe(0);
    expect(await balance(a,a.walletId)).toBe('1000');expect(await balance(b,b.walletId)).toBe('0');
    const retry=await transfer(a,body);expect(retry.status,retry.text).toBe(201);
  });

  it('rejects tampered, expired and revoked access tokens and cross-customer reads',async()=>{
    const a=await fixture(),b=await fixture();
    const [header,payload,signature]=a.token.split('.');
    const claims=JSON.parse(Buffer.from(payload,'base64url').toString('utf8'));
    const forged=header+'.'+Buffer.from(JSON.stringify({...claims,sub:b.userId})).toString('base64url')+'.'+signature;
    const expired=signAccess(config,a.userId,a.sid,new Date(Date.now()-1000));
    for(const token of [forged,expired,'invalid'])expect((await api.get(base+'/auth/me').set('Authorization','Bearer '+token)).status).toBe(401);
    expect((await api.get(base+'/wallets/'+b.walletId+'/balance').set('Authorization',auth(a))).status).toBe(404);
    expect((await api.get(base+'/operations/reconciliation').set('Authorization',auth(a))).status).toBe(403);
    await prisma.authSession.update({where:{id:a.sid},data:{revokedAt:new Date()}});
    expect((await api.get(base+'/auth/me').set('Authorization',auth(a))).status).toBe(401);
  });

  it('rejects invalid signatures and confirms no hold or balance mutation',async()=>{
    const a=await fixture(1000n),b=await fixture(),{p}=await reserve(a,b,'250');
    const e=event(p.id);expect((await webhook({...e,outcome:'FAILED'},signEvent(key,e))).status).toBe(401);
    expect(await prisma.paymentEvent.count({where:{paymentId:p.id}})).toBe(0);
    expect((await prisma.payment.findUniqueOrThrow({where:{id:p.id}})).state).toBe('PENDING');
    expect(await balance(a,a.walletId)).toBe('750');expect(await balance(b,b.walletId)).toBe('0');await reconcile([p.id]);
    const done=await webhook(event(p.id,'FAILED'));expect(done.status,done.text).toBe(200);await reconcile([p.id]);
  });

  it('reconciles a full refund and detects independent statement discrepancies without changing balances',async()=>{
    const {a,b,p,d,admin}=await opened();
    const result=await decide(admin,d.id);expect(result.status,result.text).toBe(200);await reconcile([p.id]);
    const row={paymentId:p.id,state:'SETTLED',currency:'INR',amountMinor:'250',providerReference:'sim:'+p.id};
    const scan=(rows:object[])=>api.post(base+'/operations/reconciliation/statement').set('Authorization',auth(admin)).send({rows});
    const good=await scan([row]);expect(good.status,good.text).toBe(200);expect(good.body.data[0].issues).toEqual([]);
    const bad=await scan([{...row,amountMinor:'251',providerReference:'incorrect'}]);expect(bad.status,bad.text).toBe(200);expect(bad.body.data[0].issues).toEqual(['PROVIDER_AMOUNT_MISMATCH','PROVIDER_REFERENCE_MISMATCH']);
    expect(await balance(a,a.walletId)).toBe('1000');expect(await balance(b,b.walletId)).toBe('0');
    expect(await prisma.ledgerTransaction.count({where:{reversalOfId:p.transactionId}})).toBe(1);
  });
});
