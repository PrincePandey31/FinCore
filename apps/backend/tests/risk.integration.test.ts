import 'dotenv/config';
import {randomBytes,randomUUID} from 'node:crypto';
import {beforeAll,afterAll,it,expect} from 'vitest';
import request from 'supertest';
import {prisma} from '../src/config/database.js';
import {createApp} from '../src/app.js';
import {createIdentityRouter} from '../src/modules/identity/routes.js';
import {hashPassword,signAccess} from '../src/modules/identity/crypto.js';
import {postLedger} from '../src/modules/ledger/posting.js';
import {assessTransfer,buildFeatures} from '../src/modules/risk/service.js';
import {IdentityError} from '../src/modules/identity/service.js';

const config={secret:randomBytes(32),demoMfa:true},up=async()=>true;
const api=request(createApp({database:up,redis:up},createIdentityRouter(prisma,config)));
const base='/api/v1/operations/risk';
let passwordHash:string,clearing:string;
async function actor(role:'OPERATIONS_ANALYST'|'PLATFORM_ADMIN'|'SUPPORT_AGENT'|'CUSTOMER'='OPERATIONS_ANALYST'){
  const email=`risk-${randomUUID()}@test.invalid`;
  const customer=role==='CUSTOMER'?await prisma.customer.create({data:{email,name:'Synthetic risk user'}}):null;
  const user=await prisma.identityUser.create({data:{email,passwordHash,role,customerId:customer?.id}});
  const s=await prisma.authSession.create({data:{userId:user.id,expiresAt:new Date(Date.now()+3600000)}});
  return {id:s.id,userId:user.id,user,token:signAccess(config,user.id,s.id,s.expiresAt)};
}
async function wallet(funds=0n){
  const c=await prisma.customer.create({data:{email:`risk-${randomUUID()}@test.invalid`,name:'Synthetic risk wallet'}});
  const w=await prisma.wallet.create({data:{customerId:c.id,currency:'INR'}});
  const a=await prisma.ledgerAccount.create({data:{walletId:w.id,currency:'INR',kind:'WALLET_LIABILITY'}});
  if(funds>0n) await postLedger({reference:'risk-fixture-funding:'+randomUUID(),currency:'INR',entries:[{accountId:clearing,side:'DEBIT',amountMinor:funds},{accountId:a.id,side:'CREDIT',amountMinor:funds}]});
  return a.id;
}
async function posting(source:string,dest:string,amount:bigint,at:Date,reference='transfer:v1:'+randomUUID()){
  return prisma.$transaction(async tx=>{
    const draft=await tx.ledgerTransaction.create({data:{currency:'INR',reference,createdAt:at}});
    await tx.ledgerEntry.createMany({data:[{transactionId:draft.id,accountId:source,side:'DEBIT',amountMinor:amount},{transactionId:draft.id,accountId:dest,side:'CREDIT',amountMinor:amount}]});
    return tx.ledgerTransaction.update({where:{id:draft.id},data:{state:'POSTED'}});
  });
}
async function scenario(high=false){
  const source=await wallet(100000000n),dest=await wallet(),oldDest=await wallet();
  const at=new Date(Date.now()-1000);
  if(high){for(let i=1;i<=5;i++) await posting(source,oldDest,10000n,new Date(at.getTime()-i*60000));}
  return {source,dest,oldDest,at,transaction:await posting(source,dest,high?5000000n:10000n,at)};
}
const auth=(a:{token:string})=>'Bearer '+a.token;
const assess=(a:{token:string},id:string)=>api.post(`${base}/assess/${id}`).set('Authorization',auth(a));

beforeAll(async()=>{
  const rows=await prisma.$queryRaw<{name:string}[]>`SELECT current_database() AS name`;
  if(rows[0]?.name!=='fincore_risk_test') throw new Error('Refusing writes outside fincore_risk_test');
  const live=await fetch('http://127.0.0.1:8000/health',{signal:AbortSignal.timeout(3000)});
  if(!live.ok) throw new Error('Start the Phase 8 Python service first');
  passwordHash=await hashPassword('Synthetic Risk Test Password!');
  clearing=(await prisma.ledgerAccount.create({data:{currency:'INR',kind:'CLEARING_ASSET'}})).id;
});
afterAll(()=>prisma.$disconnect());

it('rejects anonymous and unauthorized users',async()=>{
  const id=randomUUID();
  expect((await api.post(`${base}/assess/${id}`)).status).toBe(401);
  for(const role of ['CUSTOMER','SUPPORT_AGENT'] as const) expect((await assess(await actor(role),id)).status).toBe(403);
});
it('derives history from prior posted transfers, excluding current, future and non-transfer entries',async()=>{
  const f=await scenario(true);
  await posting(f.source,f.dest,100n,new Date(f.at.getTime()+1000));
  await posting(f.source,f.dest,100n,new Date(f.at.getTime()-1000),'risk-non-transfer:'+randomUUID());
  const data=await buildFeatures(prisma,f.transaction.id);
  expect(data).toEqual({currency:'INR',amountMinor:'5000000',priorCount10m:5,priorCount24h:5,priorCount30d:5,recentAmountsMinor:Array(5).fill('10000'),recipientSeen:false});
});
it('creates a low risk assessment without an alert',async()=>{
  const a=await actor(),f=await scenario();
  const r=await assess(a,f.transaction.id);
  expect(r.status,r.text).toBe(201);
  expect(r.body.data).toMatchObject({score:15,level:'LOW',baselineReady:false,alert:null});
});
it('creates a critical assessment, alert and audit records without changing ledger entries',async()=>{
  const a=await actor(),f=await scenario(true);
  const before=await prisma.ledgerEntry.findMany({where:{transactionId:f.transaction.id},orderBy:{id:'asc'}});
  const r=await assess(a,f.transaction.id);
  expect(r.status,r.text).toBe(201);
  expect(r.body.data).toMatchObject({score:100,level:'CRITICAL',baselineReady:true});
  expect(r.body.data.alert).not.toBeNull();
  expect(await prisma.auditEvent.count({where:{actorRef:a.userId,action:'RISK_ASSESSED',entityRef:r.body.data.id}})).toBe(1);
  expect(await prisma.auditEvent.count({where:{actorRef:a.userId,action:'RISK_ALERT_CREATED',entityRef:r.body.data.alert.id}})).toBe(1);
  expect(await prisma.ledgerEntry.findMany({where:{transactionId:f.transaction.id},orderBy:{id:'asc'}})).toEqual(before);
});
it('reuses the assessment across concurrent reviewers',async()=>{
  const a=await actor(),b=await actor('PLATFORM_ADMIN'),f=await scenario(true);
  const results=await Promise.all([assess(a,f.transaction.id),assess(b,f.transaction.id)]);
  expect(results.map(r=>r.status).sort()).toEqual([200,201]);
  expect(results[0].body.data.id).toBe(results[1].body.data.id);
  expect(await prisma.riskAssessment.count({where:{transactionId:f.transaction.id}})).toBe(1);
  expect(await prisma.riskAlert.count({where:{assessmentId:results[0].body.data.id}})).toBe(1);
});
it('returns an existing assessment and a paginated staff alert list',async()=>{
  const a=await actor(),f=await scenario(true);
  const first=await assess(a,f.transaction.id);
  expect(first.status,first.text).toBe(201);
  const again=await api.get(`${base}/assessments/${f.transaction.id}`).set('Authorization',auth(a));
  expect(again.body.data.id).toBe(first.body.data.id);
  const page=await api.get(`${base}/alerts?limit=1`).set('Authorization',auth(a));
  expect(page.status,page.text).toBe(200);expect(page.body.data).toHaveLength(1);
  if(page.body.page.nextCursor){
    const next=await api.get(`${base}/alerts?limit=1&cursor=${page.body.page.nextCursor}`).set('Authorization',auth(a));
    expect(next.status,next.text).toBe(200);expect(next.body.data[0].id).not.toBe(page.body.data[0].id);
  }
});
it('rejects missing transfer IDs, invalid limits and non-transfer postings',async()=>{
  const a=await actor(),f=await scenario();
  expect((await assess(a,randomUUID())).status).toBe(404);
  const non=await posting(f.source,f.dest,100n,f.at,'not-a-transfer:'+randomUUID());
  expect((await assess(a,non.id)).status).toBe(404);
  expect((await api.post(`${base}/scan`).set('Authorization',auth(a)).send({limit:6})).status).toBe(400);
});
it('keeps failed assessments retryable with no partial risk writes',async()=>{
  const a=await actor(),f=await scenario();
  await expect(assessTransfer(prisma,a,f.transaction.id,async()=>{throw new IdentityError(503,'RISK_UNAVAILABLE','offline');})).rejects.toMatchObject({status:503});
  expect(await prisma.riskAssessment.findUnique({where:{transactionId:f.transaction.id}})).toBeNull();
  expect((await assess(a,f.transaction.id)).status).toBe(201);
});
it('prevents invalid alerts and mutation of persisted risk evidence',async()=>{
  const a=await actor(),f=await scenario();
  const r=await assess(a,f.transaction.id);expect(r.status,r.text).toBe(201);
  await expect(prisma.riskAlert.create({data:{assessmentId:r.body.data.id}})).rejects.toThrow();
  await expect(prisma.riskAssessment.update({where:{id:r.body.data.id},data:{score:0}})).rejects.toThrow();
  await expect(prisma.riskAssessment.delete({where:{id:r.body.data.id}})).rejects.toThrow();
});
it('scans a bounded batch of unassessed transfers',async()=>{
  const a=await actor();await scenario();
  const r=await api.post(`${base}/scan`).set('Authorization',auth(a)).send({limit:1});
  expect(r.status,r.text).toBe(200);expect(r.body.data).toHaveLength(1);expect(r.body.data[0].status).toBe('ASSESSED');
});
