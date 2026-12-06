import { Router, type Request } from 'express';
import type { PrismaClient } from '../../generated/prisma/client.js';
import type { IdentityConfig } from '../identity/crypto.js';
import { forbidden, IdentityError, invalid, rateLimit } from '../identity/service.js';
import { exactBody, id, page, slicePage } from '../wallet/validation.js';
import { missing } from '../wallet/service.js';
import { parseTransfer } from '../transfer/validation.js';
import { canSettle, providerKey, signEvent, verifyEvent, type ProviderEvent } from './provider.js';
import { applyEvent, initiatePayment, receipt, type PaymentActor } from './service.js';

export function createPaymentRouter(db:PrismaClient,c:IdentityConfig,authenticate:(req:Request)=>Promise<PaymentActor>) {
  const router=Router(), key=providerKey(c.secret);
  function demoOnly() { if(!c.demoMfa||process.env.NODE_ENV==='production') throw forbidden(); }
  function verified(input:unknown,signature:unknown) {
    demoOnly();
    try { return verifyEvent(key,input,signature); }
    catch { throw new IdentityError(401,'INVALID_SIGNATURE','Invalid or expired provider event'); }
  }
  async function customer(req:Request) {
    const a=await authenticate(req);
    if(a.user.role!=='CUSTOMER'||!a.user.customerId) throw forbidden();
    return {...a,customerId:a.user.customerId};
  }
  async function staff(req:Request) {
    const a=await authenticate(req);
    if(!canSettle(a.user.role)) throw forbidden();
    return a;
  }
  router.post('/payments',async(req,res)=>{
    demoOnly();
    const a=await customer(req);
    await rateLimit(db,c,'payment-create',a.userId,60);
    const result=await initiatePayment(db,a,parseTransfer(req.body,req.get('Idempotency-Key')));
    res.status(result.replayed?200:201).json({success:true,...result});
  });
  router.get('/payments',async(req,res)=>{
    const a=await customer(req), {limit,cursor}=page(req.query);
    const rows=await db.payment.findMany({where:{sourceWallet:{customerId:a.customerId},...(cursor?{id:{gt:id(cursor)}}:{})},orderBy:{id:'asc'},take:limit+1});
    res.json({success:true,...slicePage(rows.map(receipt),limit,r=>r.id)});
  });
  router.get('/payments/:id',async(req,res)=>{
    const a=await customer(req),p=await db.payment.findFirst({where:{id:id(req.params.id),sourceWallet:{customerId:a.customerId}}});
    if(!p) throw missing();
    res.json({success:true,data:receipt(p)});
  });
  router.get('/operations/payments',async(req,res)=>{
    await staff(req);
    const {limit,cursor}=page(req.query,['state']);
    const state=req.query.state;
    if(state!==undefined&&state!=='PENDING'&&state!=='SETTLED'&&state!=='FAILED') throw invalid();
    const rows=await db.payment.findMany({where:{...(state?{state}:{}),...(cursor?{id:{gt:id(cursor)}}:{})},orderBy:{id:'asc'},take:limit+1});
    res.json({success:true,...slicePage(rows.map(receipt),limit,r=>r.id)});
  });
  router.post('/operations/payments/:id/simulate',async(req,res)=>{
    demoOnly();
    const a=await staff(req);
    await rateLimit(db,c,'payment-simulate',a.userId,120);
    const x=exactBody(req.body,['outcome']);
    if(x.outcome!=='SETTLED'&&x.outcome!=='FAILED') throw invalid();
    const paymentId=id(req.params.id);
    const event:ProviderEvent={eventId:paymentId,paymentId,outcome:x.outcome,timestamp:Math.floor(Date.now()/1000)};
    const result=await applyEvent(db,verified(event,signEvent(key,event)),a);
    res.json({success:true,...result});
  });
  router.post('/webhooks/simulated-payments',async(req,res)=>{
    const event=verified(req.body,req.get('X-Payment-Signature'));
    await rateLimit(db,c,'payment-webhook','provider',500);
    const result=await applyEvent(db,event);
    res.json({success:true,...result});
  });
  return router;
}
