import 'dotenv/config';
import { randomBytes,randomUUID } from 'node:crypto';
import { beforeAll,afterAll,describe,it,expect } from 'vitest';
import request from 'supertest';
import { prisma } from '../src/config/database.js';
import { createApp } from '../src/app.js';
import { createIdentityRouter } from '../src/modules/identity/routes.js';
import { hashPassword,sha } from '../src/modules/identity/crypto.js';
import { consumeTransferConfirmation, type TransferIntent } from '../src/modules/identity/service.js';
const config={secret:randomBytes(32),demoMfa:true};
const up=async()=>true;
const api=request(createApp({database:up,redis:up},createIdentityRouter(prisma,config)));
const prefix='/api/v1'; const password='Synthetic test password 2026!';
const customerEmail=`customer-${randomUUID()}@test.invalid`, otherEmail=`other-${randomUUID()}@test.invalid`, opsEmail=`ops-${randomUUID()}@test.invalid`;
let userId:string, customerId:string, walletId:string, otherWalletId:string;
const bearer=(t:string)=>`Bearer ${t}`;
async function challenge(email=customerEmail) { const r=await api.post(prefix+'/auth/login').send({email,password});expect(r.status).toBe(202);expect(r.body.data.accessToken).toBeUndefined();return r.body.data as {challengeId:string;simulationCode:string}; }
async function login(email=customerEmail) {const ch=await challenge(email);const r=await api.post(prefix+'/auth/mfa/verify').send({challengeId:ch.challengeId,code:ch.simulationCode});expect(r.status).toBe(200);return r.body.data as {accessToken:string;refreshToken:string};}
async function reauth(token:string) {const r=await api.post(prefix+'/auth/reauth').set('Authorization',bearer(token)).send({password});expect(r.status).toBe(202);const v=await api.post(prefix+'/auth/reauth/verify').set('Authorization',bearer(token)).send({challengeId:r.body.data.challengeId,code:r.body.data.simulationCode});expect(v.status).toBe(200);}
function intent():TransferIntent {return {intentId:randomUUID(),sourceWalletId:walletId,destinationWalletId:otherWalletId,currency:'INR',amountMinor:'100'}};
beforeAll(async()=>{
  const rows=await prisma.$queryRaw<{name:string}[]>`SELECT current_database() AS name`;
  if(rows[0]?.name!=='fincore_identity_test')throw new Error('Refusing to write outside fincore_identity_test');
  const r=await api.post(prefix+'/auth/register').send({name:'Synthetic customer',email:customerEmail,password});expect(r.status).toBe(201);
  const u=await prisma.identityUser.findUniqueOrThrow({where:{email:customerEmail}});userId=u.id;customerId=u.customerId!;
  walletId=(await prisma.wallet.create({data:{customerId,currency:'INR'}})).id;
  const other=await prisma.customer.create({data:{email:otherEmail,name:'Other synthetic customer'}});
  otherWalletId=(await prisma.wallet.create({data:{customerId:other.id,currency:'INR'}})).id;
  await prisma.identityUser.create({data:{email:opsEmail,role:'OPERATIONS_ANALYST',passwordHash:await hashPassword(password)}});
});
afterAll(async()=>{await prisma.$disconnect();});
describe('financial identity database and HTTP security',()=>{
  it('rejects role injection and duplicate registration; stores no plaintext password',async()=>{
    expect((await api.post(prefix+'/auth/register').send({name:'x',email:otherEmail,password,role:'PLATFORM_ADMIN'})).status).toBe(400);
    expect((await api.post(prefix+'/auth/register').send({name:'Duplicate',email:customerEmail,password})).status).toBe(409);
    const u=await prisma.identityUser.findUniqueOrThrow({where:{id:userId}});expect(u.role).toBe('CUSTOMER');expect(u.passwordHash).not.toContain(password);
  });
  it('rejects incorrect credentials and anonymous access',async()=>{
    expect((await api.post(prefix+'/auth/login').send({email:customerEmail,password:'Incorrect long password'})).status).toBe(401);
    expect((await api.get(prefix+'/auth/me')).status).toBe(401);
  });
  it('enforces MFA attempts and denies consumed challenges',async()=>{
    const ch=await challenge();const wrong=ch.simulationCode==='000000'?'111111':'000000';
    for(let i=0;i<5;i++)expect((await api.post(prefix+'/auth/mfa/verify').send({challengeId:ch.challengeId,code:wrong})).status).toBe(401);
    expect((await api.post(prefix+'/auth/mfa/verify').send({challengeId:ch.challengeId,code:ch.simulationCode})).status).toBe(401);
    const valid=await challenge();const payload={challengeId:valid.challengeId,code:valid.simulationCode};
    expect((await api.post(prefix+'/auth/mfa/verify').send(payload)).status).toBe(200);expect((await api.post(prefix+'/auth/mfa/verify').send(payload)).status).toBe(401);
  });
  it('rejects an expired challenge',async()=>{
    const ch=await challenge(); await prisma.mfaChallenge.update({where:{id:ch.challengeId},data:{createdAt:new Date(Date.now()-600000),expiresAt:new Date(Date.now()-1000)}});
    expect((await api.post(prefix+'/auth/mfa/verify').send({challengeId:ch.challengeId,code:ch.simulationCode})).status).toBe(401);
  });
  it('rotates hashed refresh credentials and revokes family on replay',async()=>{
    const t=await login();const old=await prisma.refreshCredential.findUniqueOrThrow({where:{tokenHash:sha(t.refreshToken)}});expect(old.tokenHash).not.toBe(t.refreshToken);
    const rotated=await api.post(prefix+'/auth/refresh').send({refreshToken:t.refreshToken});expect(rotated.status).toBe(200);expect(rotated.body.data.refreshToken).not.toBe(t.refreshToken);
    expect((await api.post(prefix+'/auth/refresh').send({refreshToken:t.refreshToken})).status).toBe(401);
    expect((await api.get(prefix+'/auth/me').set('Authorization',bearer(rotated.body.data.accessToken))).status).toBe(401);
    expect((await prisma.auditEvent.count({where:{actorRef:userId,action:'REFRESH_REPLAY_REVOKED'}}))).toBeGreaterThan(0);
  });
  it('serializes concurrent refresh and revokes replayed session',async()=>{
    const t=await login();const results=await Promise.all([1,2].map(()=>api.post(prefix+'/auth/refresh').send({refreshToken:t.refreshToken})));
    expect(results.map(r=>r.status).sort()).toEqual([200,401]);const winner=results.find(r=>r.status===200)!;
    expect((await api.get(prefix+'/auth/me').set('Authorization',bearer(winner.body.data.accessToken))).status).toBe(401);
  });
  it('enforces resource ownership and operations RBAC',async()=>{
    const t=await login();const h=bearer(t.accessToken);
    expect((await api.get(prefix+'/wallets/'+walletId).set('Authorization',h)).status).toBe(200);
    expect((await api.get(prefix+'/wallets/'+otherWalletId).set('Authorization',h)).status).toBe(404);
    expect((await api.get(prefix+'/operations/audit').set('Authorization',h)).status).toBe(403);
    const ops=await login(opsEmail);expect((await api.get(prefix+'/operations/audit').set('Authorization',bearer(ops.accessToken))).status).toBe(200);
    expect((await api.get(prefix+'/wallets/'+walletId).set('Authorization',bearer(ops.accessToken))).status).toBe(403);
  });
  it('revokes access and refresh on logout',async()=>{
    const t=await login();expect((await api.post(prefix+'/auth/logout').set('Authorization',bearer(t.accessToken))).status).toBe(204);
    expect((await api.get(prefix+'/auth/me').set('Authorization',bearer(t.accessToken))).status).toBe(401);
    expect((await api.post(prefix+'/auth/refresh').send({refreshToken:t.refreshToken})).status).toBe(401);
  });
  it('requires reauthentication and enforces exact, single-use transfer confirmation',async()=>{
    // Use a separate identity to avoid the account login rate ceiling in this suite.
    const email=`confirm-${randomUUID()}@test.invalid`;expect((await api.post(prefix+'/auth/register').send({name:'Confirmation customer',email,password})).status).toBe(201);
    const u=await prisma.identityUser.findUniqueOrThrow({where:{email}});
    const w=await prisma.wallet.create({data:{customerId:u.customerId!,currency:'INR'}});
    const t=await login(email),h=bearer(t.accessToken),i={...intent(),sourceWalletId:w.id};
    expect((await api.post(prefix+'/transfers/confirmations').set('Authorization',h).send(i)).status).toBe(403);
    await reauth(t.accessToken);
    expect((await api.post(prefix+'/transfers/confirmations').set('Authorization',h).send({...i,sourceWalletId:walletId})).status).toBe(404);
    const r=await api.post(prefix+'/transfers/confirmations').set('Authorization',h).send(i);expect(r.status).toBe(201);
    const sid=(await api.get(prefix+'/auth/me').set('Authorization',h)).body.data.sessionId as string;
    const id=r.body.data.confirmationId as string;
    const consume=(input:TransferIntent)=>prisma.$transaction(tx=>consumeTransferConfirmation(tx,u.id,sid,id,input));
    await expect(consume({...i,amountMinor:'101'})).rejects.toThrow();
    await expect(prisma.$transaction(async tx=>{await consumeTransferConfirmation(tx,u.id,sid,id,i);throw new Error('ROLLBACK_TEST');})).rejects.toThrow('ROLLBACK_TEST');
    expect((await prisma.transferConfirmation.findUniqueOrThrow({where:{id}})).consumedAt).toBeNull();
    await consume(i);await expect(consume(i)).rejects.toThrow();
    expect((await prisma.auditEvent.count({where:{actorRef:u.id,action:'TRANSFER_CONFIRMATION_CONSUMED',entityRef:id}}))).toBe(1);
  });
  it('denies disabled users with existing tokens',async()=>{
    const email=`disabled-${randomUUID()}@test.invalid`;expect((await api.post(prefix+'/auth/register').send({name:'Disabled test',email,password})).status).toBe(201);
    const t=await login(email);await prisma.identityUser.update({where:{email},data:{disabled:true}});
    expect((await api.get(prefix+'/auth/me').set('Authorization',bearer(t.accessToken))).status).toBe(401);
    expect((await api.post(prefix+'/auth/refresh').send({refreshToken:t.refreshToken})).status).toBe(401);
  });
});
