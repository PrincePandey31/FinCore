import 'dotenv/config';
import {randomBytes,randomUUID} from 'node:crypto';
import {beforeAll,afterAll,describe,it,expect} from 'vitest';
import request from 'supertest';
import {prisma} from '../src/config/database.js';
import {createApp} from '../src/app.js';
import {createIdentityRouter} from '../src/modules/identity/routes.js';
import {hashPassword,signAccess} from '../src/modules/identity/crypto.js';
import {postLedger} from '../src/modules/ledger/posting.js';
const config={secret:randomBytes(32),demoMfa:true},up=async()=>true;
const api=request(createApp({database:up,redis:up},createIdentityRouter(prisma,config)));
const base='/api/v1';
let a:{id:string;customerId:string|null;token:string;sid:string},b:typeof a,c:typeof a,staff:typeof a;
let wa:string,wb:string,wc:string,beneficiary:string,otherBeneficiary:string;
const auth=(u:typeof a)=>`Bearer ${u.token}`;
const unique=()=>randomUUID();
async function fixture(role:'CUSTOMER'|'OPERATIONS_ANALYST'='CUSTOMER'){
  const email=`wallet-${unique()}@test.invalid`;
  const customer=role==='CUSTOMER'?await prisma.customer.create({data:{email,name:'Synthetic profile'}}):null;
  const user=await prisma.identityUser.create({data:{email,role,customerId:customer?.id,passwordHash:await hashPassword('Synthetic Wallet Test Password!')}});
  const session=await prisma.authSession.create({data:{userId:user.id,expiresAt:new Date(Date.now()+3600000)}});
  return {id:user.id,customerId:user.customerId,token:signAccess(config,user.id,session.id,session.expiresAt),sid:session.id};
}
async function makeWallet(u:typeof a){const r=await api.post(base+'/wallets').set('Authorization',auth(u)).send({currency:'INR'});expect(r.status).toBe(201);return r.body.data.id as string;}
async function balance(u:typeof a,w:string){return api.get(base+`/wallets/${w}/balance`).set('Authorization',auth(u));}
beforeAll(async()=>{
  const rows=await prisma.$queryRaw<{name:string}[]>`SELECT current_database() AS name`;
  if(rows[0]?.name!=='fincore_wallet_test')throw new Error('Refusing writes outside fincore_wallet_test');
  a=await fixture();b=await fixture();c=await fixture();staff=await fixture('OPERATIONS_ANALYST');
});
afterAll(async()=>{await prisma.$disconnect();});
describe('wallet and customer APIs',()=>{
  it('rejects anonymous and staff access to customer resources',async()=>{
    expect((await api.get(base+'/customers/me')).status).toBe(401);expect((await api.get(base+'/wallets').set('Authorization',auth(staff))).status).toBe(403);
  });
  it('returns own profile and permits name-only update with audit',async()=>{
    const r=await api.get(base+'/customers/me').set('Authorization',auth(a));expect(r.status).toBe(200);expect(r.body.data.id).toBe(a.customerId);expect(r.body.data.passwordHash).toBeUndefined();
    const updated=await api.patch(base+'/customers/me').set('Authorization',auth(a)).send({name:'Updated Synthetic'});expect(updated.status).toBe(200);expect(updated.body.data.name).toBe('Updated Synthetic');
    expect(await prisma.auditEvent.count({where:{actorRef:a.id,action:'CUSTOMER_PROFILE_UPDATED',entityRef:a.customerId!}})).toBe(1);
  });
  it('rejects mass assignment and invalid currencies',async()=>{
    expect((await api.patch(base+'/customers/me').set('Authorization',auth(a)).send({name:'Changed',email:'x@test.invalid'})).status).toBe(400);
    expect((await api.post(base+'/wallets').set('Authorization',auth(a)).send({currency:'USD'})).status).toBe(400);
  });
  it('creates an empty wallet and immutable liability account atomically',async()=>{
    wa=await makeWallet(a);wb=await makeWallet(b);wc=await makeWallet(c);
    const account=await prisma.ledgerAccount.findUniqueOrThrow({where:{walletId:wa}});expect(account.kind).toBe('WALLET_LIABILITY');
    const r=await balance(a,wa);expect(r.status).toBe(200);expect(r.body.data.availableBalanceMinor).toBe('0');
    expect(await prisma.auditEvent.count({where:{actorRef:a.id,action:'WALLET_CREATED',entityRef:wa}})).toBe(1);
  });
  it('rejects duplicate wallet and lists only owned wallets',async()=>{
    expect((await api.post(base+'/wallets').set('Authorization',auth(a)).send({currency:'INR'})).status).toBe(409);
    const r=await api.get(base+'/wallets?limit=1').set('Authorization',auth(a));expect(r.status).toBe(200);expect(r.body.data.map((x:{id:string})=>x.id)).toEqual([wa]);expect(r.body.page.nextCursor).toBeNull();
    expect((await api.get(base+`/wallets/${wa}`).set('Authorization',auth(a))).status).toBe(200);
  });
  it('denies access to other wallets and invalid pagination',async()=>{
    expect((await balance(a,wb)).status).toBe(404);expect((await api.get(base+`/wallets/${wb}/transactions`).set('Authorization',auth(a))).status).toBe(404);
    expect((await api.get(base+'/wallets?limit=101').set('Authorization',auth(a))).status).toBe(400);
  });
  it('derives balances from multiple postings and only active holds',async()=>{
    const acc=await prisma.ledgerAccount.findUniqueOrThrow({where:{walletId:wa}});
    const clearing=await prisma.ledgerAccount.create({data:{currency:'INR',kind:'CLEARING_ASSET'}});
    await postLedger({reference:'wallet-credit:'+unique(),currency:'INR',entries:[{accountId:clearing.id,side:'DEBIT',amountMinor:500000n},{accountId:acc.id,side:'CREDIT',amountMinor:500000n}]});
    await postLedger({reference:'wallet-debit:'+unique(),currency:'INR',entries:[{accountId:acc.id,side:'DEBIT',amountMinor:12500n},{accountId:clearing.id,side:'CREDIT',amountMinor:12500n}]});
    await prisma.hold.createMany({data:[{walletId:wa,amountMinor:10000n,state:'ACTIVE'},{walletId:wa,amountMinor:999n,state:'RELEASED'},{walletId:wa,amountMinor:777n,state:'CAPTURED'}]});
    const r=await balance(a,wa);expect(r.status).toBe(200);expect(r.body.data).toMatchObject({ledgerBalanceMinor:'487500',reservedBalanceMinor:'10000',availableBalanceMinor:'477500'});
  });
  it('paginates transaction history without duplicates and validates dates',async()=>{
    const url=base+`/wallets/${wa}/transactions`,r=await api.get(url+'?limit=1').set('Authorization',auth(a));expect(r.status).toBe(200);expect(r.body.data).toHaveLength(1);expect(r.body.page.nextCursor).toBeTruthy();
    const next=await api.get(url).query({limit:1,cursor:r.body.page.nextCursor}).set('Authorization',auth(a));expect(next.status).toBe(200);expect(next.body.data).toHaveLength(1);expect(next.body.data[0].transactionId).not.toBe(r.body.data[0].transactionId);expect(next.body.page.nextCursor).toBeNull();
    const filtered=await api.get(url).query({from:'2099-01-01T00:00:00.000Z'}).set('Authorization',auth(a));expect(filtered.status).toBe(200);expect(filtered.body.data).toEqual([]);
    expect((await api.get(url+'?from=bad').set('Authorization',auth(a))).status).toBe(400);
  });
it('exports an owned bounded statement and rejects anonymous or foreign wallet access',async()=>{
    const path=base+`/wallets/${wa}/statement`;
    expect((await api.get(path)).status).toBe(401);
    expect((await api.get(path).set('Authorization',auth(b))).status).toBe(404);
    expect((await api.get(path).set('Authorization',auth(staff))).status).toBe(403);
    expect((await api.get(path+'?limit=101').set('Authorization',auth(a))).status).toBe(400);
    const r=await api.get(path+'?limit=1').set('Authorization',auth(a));
    expect(r.status).toBe(200);expect(r.headers['content-disposition']).toContain('attachment');
    expect(r.body).toMatchObject({walletId:wa,currency:'INR',scope:'page'});
    expect(r.body.data).toHaveLength(1);expect(r.body.page.nextCursor).toBeTruthy();
    const row=r.body.data[0];expect(r.body.totals.netMinor).toBe((BigInt(row.creditMinor)-BigInt(row.debitMinor)).toString());
    const next=await api.get(path).query({limit:1,cursor:r.body.page.nextCursor}).set('Authorization',auth(a));
    expect(next.status).toBe(200);expect(next.body.data[0].transactionId).not.toBe(row.transactionId);
  });

  it('creates beneficiaries without disclosing target customer information',async()=>{
    const r=await api.post(base+'/beneficiaries').set('Authorization',auth(a)).send({walletId:wb,label:'Demo recipient'});expect(r.status).toBe(201);beneficiary=r.body.data.id;expect(Object.keys(r.body.data).sort()).toEqual(['id','label','walletId']);
    const second=await api.post(base+'/beneficiaries').set('Authorization',auth(a)).send({walletId:wc,label:'Second recipient'});expect(second.status).toBe(201);
    const other=await api.post(base+'/beneficiaries').set('Authorization',auth(b)).send({walletId:wa,label:'Other owner'});expect(other.status).toBe(201);otherBeneficiary=other.body.data.id;
    expect((await api.post(base+'/beneficiaries').set('Authorization',auth(a)).send({walletId:wb,label:'Duplicate'})).status).toBe(409);
    expect((await api.post(base+'/beneficiaries').set('Authorization',auth(a)).send({walletId:wa,label:'Self'})).status).toBe(404);
  });
  it('paginates beneficiaries and enforces ownership for read, update, delete',async()=>{
    const path=base+'/beneficiaries',r=await api.get(path+'?limit=1').set('Authorization',auth(a));expect(r.status).toBe(200);expect(r.body.page.nextCursor).toBeTruthy();
    const next=await api.get(path).query({limit:1,cursor:r.body.page.nextCursor}).set('Authorization',auth(a));expect(next.status).toBe(200);expect(next.body.data[0].id).not.toBe(r.body.data[0].id);expect(next.body.data[0].id).not.toBe(otherBeneficiary);
    for(const method of ['get','delete'] as const)expect((await api[method](path+'/'+otherBeneficiary).set('Authorization',auth(a))).status).toBe(404);
    expect((await api.patch(path+'/'+otherBeneficiary).set('Authorization',auth(a)).send({label:'Invalid'})).status).toBe(404);
  });
  it('updates and removes own beneficiary with audit and leaves ledger intact',async()=>{
    const path=base+'/beneficiaries/'+beneficiary;
    const count=await prisma.ledgerEntry.count();
    expect((await api.patch(path).set('Authorization',auth(a)).send({label:'Renamed'})).body.data.label).toBe('Renamed');
    expect((await api.delete(path).set('Authorization',auth(a))).status).toBe(204);expect((await api.get(path).set('Authorization',auth(a))).status).toBe(404);
    expect(await prisma.ledgerEntry.count()).toBe(count);expect(await prisma.auditEvent.count({where:{actorRef:a.id,entityRef:beneficiary,action:{in:['BENEFICIARY_CREATED','BENEFICIARY_UPDATED','BENEFICIARY_REMOVED']}}})).toBe(3);
  });
  it('fails closed on missing ledger account and on revoked sessions',async()=>{
    const orphan=await fixture();const w=await prisma.wallet.create({data:{customerId:orphan.customerId!,currency:'INR'}});
    expect((await balance(orphan,w.id)).status).toBe(409);
    await prisma.authSession.update({where:{id:a.sid},data:{revokedAt:new Date()}});expect((await balance(a,wa)).status).toBe(401);
  });
});
