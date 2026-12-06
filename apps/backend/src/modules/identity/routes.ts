import { createDisputeRouter } from '../dispute/routes.js';
import { createPaymentRouter } from '../payment/routes.js';
import { createRiskRouter } from '../risk/routes.js';
import { createAnalyticsRouter } from '../analytics/routes.js';
import { createTransferRouter } from '../transfer/routes.js';
import { createWalletRouter } from '../wallet/routes.js';
import { Router, type Request, type ErrorRequestHandler } from 'express';
import type { PrismaClient } from '../../generated/prisma/client.js';
import { hashPassword, verifyPassword, verifyAccess, passwordOk, uuid, type IdentityConfig } from './crypto.js';
import { IdentityError, active, audit, createConfirmation, denied, forbidden, invalid, issueChallenge, lockedSession, parseIntent, rateLimit, rotate, verifyChallenge } from './service.js';

function body(req: Request, keys: string[]) {
  const x: unknown=req.body;
  if (!x||typeof x!=='object'||Array.isArray(x)||Object.keys(x).sort().join(',')!==keys.slice().sort().join(',')) throw invalid();
  return x as Record<string,unknown>;
}
function email(value: unknown) {
  if (typeof value!=='string') throw invalid();
  const s=value.trim().toLowerCase();
  if (s.length>254||!/^[\x21-\x7e]+$/.test(s)||!(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s))) throw invalid();
  return s;
}
function pass(value: unknown) { if (!passwordOk(value)) throw invalid(); return value; }
function challenge(value: unknown, code: unknown) { if (!uuid(value)||typeof code!=='string'||!/^\d{6}$/.test(code)) throw invalid(); return {id:value,code}; }
export function createIdentityRouter(db: PrismaClient, c: IdentityConfig) {
  const router=Router();
  router.use((_req,res,next)=>{res.setHeader('Cache-Control','no-store');next();});
  const ip=(req:Request)=>req.socket.remoteAddress??'unknown';
  async function auth(req: Request) {
    const match=/^Bearer ([^\s]+)$/.exec(req.get('authorization')??'');
    const claims=match?verifyAccess(c,match[1]):null;
    if (!claims) throw denied();
    const session=await db.authSession.findUnique({where:{id:claims.sid},include:{user:true}});
    if (!session||session.userId!==claims.sub||!active(session)) throw denied();
    return session;
  }
  router.use(createRiskRouter(db,c,auth));
  router.use(createPaymentRouter(db,c,auth));
  router.use(createDisputeRouter(db,c,auth));
  router.use(createAnalyticsRouter(db,c,auth));
  router.use(createTransferRouter(db,c,auth));
  router.use(createWalletRouter(db,c,auth));
  router.post('/auth/register',async(req,res)=>{
    await rateLimit(db,c,'register-ip',ip(req),15);
    const x=body(req,['email','password','name']);
    const normalized=email(x.email), password=pass(x.password);
    if (typeof x.name!=='string'||x.name.trim().length<2||x.name.trim().length>100) throw invalid();
    const name=x.name.trim(), passwordHash=await hashPassword(password);
    const user=await db.$transaction(async tx=>{
      // Never attach an account to a pre-existing Phase 3 customer by email alone.
      const customer=await tx.customer.create({data:{email:normalized,name}});
      const user=await tx.identityUser.create({data:{email:normalized,passwordHash,customerId:customer.id,role:'CUSTOMER'}});
      await audit(tx,user.id,'CUSTOMER_REGISTERED',customer.id);
      return user;
    });
    res.status(201).json({success:true,data:{id:user.id,role:user.role}});
  });
  router.post('/auth/login',async(req,res)=>{
    await rateLimit(db,c,'login-ip',ip(req),50);
    const x=body(req,['email','password']);
    const normalized=email(x.email), password=pass(x.password);
    await rateLimit(db,c,'login-account',normalized,10);
    const user=await db.identityUser.findUnique({where:{email:normalized}});
    const valid=await verifyPassword(password,user?.passwordHash);
    if (!user||user.disabled||!valid) {await audit(db,'anonymous','LOGIN_REJECTED','identity');throw denied();}
    const result=await db.$transaction(async tx=>issueChallenge(tx,c,user.id,'LOGIN'));
    res.status(202).json({success:true,data:result});
  });
  router.post('/auth/mfa/verify',async(req,res)=>{
    await rateLimit(db,c,'mfa-ip',ip(req),100);
    const x=body(req,['challengeId','code']); const ch=challenge(x.challengeId,x.code);
    const result=await db.$transaction(tx=>verifyChallenge(tx,c,ch.id,ch.code,'LOGIN'));
    if (!result) throw denied();
    res.json({success:true,data:result});
  });
  router.post('/auth/refresh',async(req,res)=>{
    await rateLimit(db,c,'refresh-ip',ip(req),120);
    const x=body(req,['refreshToken']); if (typeof x.refreshToken!=='string') throw invalid();
    const result=await rotate(db,c,x.refreshToken);
    if (!result) throw denied();
    res.json({success:true,data:result});
  });
  router.post('/auth/logout',async(req,res)=>{
    const s=await auth(req);
    await db.$transaction(async tx=>{
      const current=await lockedSession(tx,s.id);
      if (!current||!active(current)) throw denied();
      await tx.authSession.update({where:{id:s.id},data:{revokedAt:new Date(),reauthenticatedUntil:null}});
      await audit(tx,s.userId,'SESSION_REVOKED',s.id);
    });
    res.status(204).end();
  });
  router.get('/auth/me',async(req,res)=>{
    const s=await auth(req); res.json({success:true,data:{id:s.user.id,email:s.user.email,role:s.user.role,customerId:s.user.customerId,sessionId:s.id}});
  });
  router.post('/auth/reauth',async(req,res)=>{
    const s=await auth(req); await rateLimit(db,c,'reauth-user',s.userId,10);
    const x=body(req,['password']);
    if (!await verifyPassword(pass(x.password),s.user.passwordHash)) {await audit(db,s.userId,'REAUTH_REJECTED',s.id);throw denied();}
    const result=await db.$transaction(async tx=>{
      const current=await lockedSession(tx,s.id);
      if (!current||!active(current)) throw denied();
      return issueChallenge(tx,c,s.userId,'REAUTH',s.id);
    });
    res.status(202).json({success:true,data:result});
  });
  router.post('/auth/reauth/verify',async(req,res)=>{
    const s=await auth(req); await rateLimit(db,c,'reauth-verify',s.userId,30);
    const x=body(req,['challengeId','code']); const ch=challenge(x.challengeId,x.code);
    const result=await db.$transaction(tx=>verifyChallenge(tx,c,ch.id,ch.code,'REAUTH',s.userId,s.id));
    if (!result) throw denied();
    res.json({success:true,data:result});
  });
  router.get('/wallets/:id',async(req,res)=>{
    const s=await auth(req); if (s.user.role!=='CUSTOMER'||!s.user.customerId) throw forbidden();
    const id=req.params.id; if (!uuid(id)) throw invalid();
    const wallet=await db.wallet.findFirst({where:{id,customerId:s.user.customerId},select:{id:true,currency:true,createdAt:true}});
    if (!wallet) throw new IdentityError(404,'NOT_FOUND','Wallet not found');
    res.json({success:true,data:wallet});
  });
  router.post('/transfers/confirmations',async(req,res)=>{
    const s=await auth(req); await rateLimit(db,c,'confirm-user',s.userId,30);
    const intent=parseIntent(req.body);
    const result=await db.$transaction(tx=>createConfirmation(tx,s.userId,s.id,intent));
    res.status(201).json({success:true,data:result});
  });
  router.get('/operations/audit',async(req,res)=>{
    const s=await auth(req);
    if (s.user.role!=='OPERATIONS_ANALYST'&&s.user.role!=='PLATFORM_ADMIN') {await audit(db,s.userId,'ACCESS_DENIED','operations:audit');throw forbidden();}
    const data=await db.auditEvent.findMany({take:50,orderBy:[{createdAt:'desc'},{id:'desc'}],select:{id:true,actorRef:true,action:true,entityRef:true,createdAt:true}});
    res.json({success:true,data});
  });
  const errors:ErrorRequestHandler=(err,_req,res,next)=>{
    if (res.headersSent) {next(err);return;}
    const known=err instanceof IdentityError?err:err?.code==='P2002'?new IdentityError(409,'CONFLICT','Record already exists'):null;
    if (!known) {next(err);return;}
    if (known.status===429) res.setHeader('Retry-After','600');
    res.status(known.status).json({success:false,error:{code:known.code,message:known.message},requestId:res.getHeader('X-Request-ID')});
  };
  router.use(errors);
  return router;
}
