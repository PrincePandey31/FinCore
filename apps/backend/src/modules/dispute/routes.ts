import { Router, type Request } from 'express';
import type { PrismaClient } from '../../generated/prisma/client.js';
import type { IdentityConfig } from '../identity/crypto.js';
import { forbidden, invalid, rateLimit } from '../identity/service.js';
import { cleanText, exactBody, id, page, slicePage } from '../wallet/validation.js';
import type { PaymentActor } from '../payment/service.js';
import { receipt } from '../payment/service.js';
import { canReview } from './policy.js';
import { decideDispute, disputeReceipt, openDispute } from './service.js';
import { compareStatement, inspectPayment, type StatementRow } from './reconciliation.js';

const include={hold:true,events:true,dispute:true,transaction:{include:{settlement:true,entries:{include:{account:true}},reversal:{include:{entries:{include:{account:true}}}}}}} as const;
export function parseStatement(input:unknown):StatementRow[] {
  const {rows}=exactBody(input,['rows']);
  if(!Array.isArray(rows)||rows.length<1||rows.length>100) throw invalid();
  const result=rows.map(raw=>{
    const r=exactBody(raw,['paymentId','state','currency','amountMinor','providerReference']);
    if((r.state!=='SETTLED'&&r.state!=='FAILED')||r.currency!=='INR'||typeof r.amountMinor!=='string'||!/^[1-9][0-9]{0,18}$/.test(r.amountMinor)||BigInt(r.amountMinor)>9223372036854775807n) throw invalid();
    return {paymentId:id(r.paymentId),state:r.state,currency:r.currency,amountMinor:r.amountMinor,providerReference:cleanText(r.providerReference,1,150)} as StatementRow;
  });
  if(new Set(result.map(r=>r.paymentId)).size!==result.length) throw invalid();
  return result;
}
export function createDisputeRouter(db:PrismaClient,c:IdentityConfig,authenticate:(req:Request)=>Promise<PaymentActor>) {
  const router=Router();
  async function customer(req:Request) {
    const a=await authenticate(req);
    if(a.user.role!=='CUSTOMER'||!a.user.customerId) throw forbidden();
    return {...a,customerId:a.user.customerId};
  }
  async function staff(req:Request) {
    const a=await authenticate(req);
    if(!canReview(a.user.role)) throw forbidden();
    return a;
  }
  function demoOnly() { if(!c.demoMfa||process.env.NODE_ENV==='production') throw forbidden(); }
  router.get('/disputes/eligible',async(req,res)=>{
    const a=await customer(req),{limit,cursor}=page(req.query);
    const rows=await db.payment.findMany({where:{sourceWallet:{customerId:a.customerId},state:'SETTLED',dispute:null,transaction:{is:{reversal:null}},...(cursor?{id:{gt:id(cursor)}}:{})},orderBy:{id:'asc'},take:limit+1});
    res.json({success:true,...slicePage(rows.map(receipt),limit,r=>r.id)});
  });
  router.post('/disputes',async(req,res)=>{
    demoOnly();const a=await customer(req);
    await rateLimit(db,c,'dispute-create',a.userId,30);
    const body=exactBody(req.body,['paymentId','reason']);
    const result=await openDispute(db,a,id(body.paymentId),cleanText(body.reason,5,500));
    res.status(result.replayed?200:201).json({success:true,...result});
  });
  router.get('/disputes',async(req,res)=>{
    const a=await customer(req),{limit,cursor}=page(req.query);
    const rows=await db.dispute.findMany({where:{payment:{sourceWallet:{customerId:a.customerId}},...(cursor?{id:{gt:id(cursor)}}:{})},orderBy:{id:'asc'},take:limit+1});
    res.json({success:true,...slicePage(rows.map(disputeReceipt),limit,r=>r.id)});
  });
  router.get('/operations/disputes',async(req,res)=>{
    await staff(req);const {limit,cursor}=page(req.query,['state']),state=req.query.state;
    if(state!==undefined&&state!=='OPEN'&&state!=='REFUNDED'&&state!=='REJECTED') throw invalid();
    const rows=await db.dispute.findMany({where:{...(state?{state}:{}),...(cursor?{id:{gt:id(cursor)}}:{})},orderBy:{id:'asc'},take:limit+1});
    res.json({success:true,...slicePage(rows.map(disputeReceipt),limit,r=>r.id)});
  });
  router.post('/operations/disputes/:id/decision',async(req,res)=>{
    demoOnly();const a=await staff(req);
    await rateLimit(db,c,'dispute-decision',a.userId,60);
    const b=exactBody(req.body,['decision','resolution']);
    if(b.decision!=='REFUND'&&b.decision!=='REJECT') throw invalid();
    res.json({success:true,...await decideDispute(db,a,id(req.params.id),b.decision,cleanText(b.resolution,5,500))});
  });
  router.get('/operations/reconciliation',async(req,res)=>{
    const a=await staff(req),{limit,cursor}=page(req.query);
    await rateLimit(db,c,'reconciliation-scan',a.userId,120);
    const rows=await db.$transaction(tx=>tx.payment.findMany({where:cursor?{id:{gt:id(cursor)}}:{},orderBy:{id:'asc'},take:limit+1,include}),{isolationLevel:'RepeatableRead',timeout:20000});
    res.json({success:true,...slicePage(rows.map(inspectPayment),limit,r=>r.paymentId)});
  });
  router.post('/operations/reconciliation/statement',async(req,res)=>{
    const a=await staff(req);await rateLimit(db,c,'reconciliation-statement',a.userId,30);
    const rows=parseStatement(req.body);
    const local=await db.$transaction(tx=>tx.payment.findMany({where:{id:{in:rows.map(r=>r.paymentId)}},include:{transaction:{include:{settlement:true}}}}),{isolationLevel:'RepeatableRead',timeout:20000});
    const byId=new Map(local.map(p=>[p.id,p]));
    res.json({success:true,data:rows.map(row=>compareStatement(row,byId.get(row.paymentId)??null))});
  });
  return router;
}
