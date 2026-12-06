import { Router,type Request } from 'express';
import type { PrismaClient } from '../../generated/prisma/client.js';
import { uuid,type IdentityConfig } from '../identity/crypto.js';
import { audit,forbidden,invalid,rateLimit,IdentityError } from '../identity/service.js';
import { assessTransfer,canReview,notFound,type RiskActor } from './service.js';
import { scoreRisk,type RiskScorer } from './client.js';

export function createRiskRouter(db:PrismaClient,c:IdentityConfig,authenticate:(req:Request)=>Promise<RiskActor>,scorer:RiskScorer=scoreRisk){
  const router=Router();
  async function staff(req:Request){
    const actor=await authenticate(req);
    if(!canReview(actor.user.role)){
      await audit(db,actor.userId,'ACCESS_DENIED','operations:risk');
      throw forbidden();
    }
    await rateLimit(db,c,'risk-staff',actor.userId,60);
    return actor;
  }
  router.post('/operations/risk/assess/:transactionId',async(req,res)=>{
    const actor=await staff(req), id=req.params.transactionId;
    if(!uuid(id)) throw invalid();
    const result=await assessTransfer(db,actor,id,scorer);
    res.status(result.replayed?200:201).json({success:true,...result});
  });
  router.post('/operations/risk/scan',async(req,res)=>{
    const actor=await staff(req);
    const body:unknown=req.body;
    if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).some(k=>k!=='limit')) throw invalid();
    const limit=(body as {limit?:unknown}).limit??3;
    if(typeof limit!=='number'||!Number.isInteger(limit)||limit<1||limit>5) throw invalid();
    const candidates=await db.ledgerTransaction.findMany({where:{state:'POSTED',reference:{startsWith:'transfer:v1:'},riskAssessment:null},orderBy:[{createdAt:'asc'},{id:'asc'}],select:{id:true},take:limit});
    const results=[];
    for(const candidate of candidates){
      try {
        const result=await assessTransfer(db,actor,candidate.id,scorer);
        results.push({transactionId:candidate.id,status:'ASSESSED',level:result.data.level,replayed:result.replayed});
      } catch(err){
        if(!(err instanceof IdentityError)||err.status===401||err.status===403) throw err;
        results.push({transactionId:candidate.id,status:'FAILED',code:err.code});
        if(err.status>=500) break;
      }
    }
    res.json({success:true,data:results});
  });
  router.get('/operations/risk/assessments/:transactionId',async(req,res)=>{
    await staff(req);
    const id=req.params.transactionId;
    if(!uuid(id)) throw invalid();
    const data=await db.riskAssessment.findUnique({where:{transactionId:id},include:{alert:true}});
    if(!data) throw notFound();
    res.json({success:true,data});
  });
  router.get('/operations/risk/alerts',async(req,res)=>{
    await staff(req);
    if(Object.keys(req.query).some(k=>!['limit','cursor'].includes(k))) throw invalid();
    const limitText=req.query.limit??'20', cursor=req.query.cursor;
    if(typeof limitText!=='string'||!/^\d{1,2}$/.test(limitText)) throw invalid();
    const limit=Number(limitText);
    if(limit<1||limit>50||(cursor!==undefined&&!uuid(cursor))) throw invalid();
    const anchor=typeof cursor==='string'?await db.riskAlert.findUnique({where:{id:cursor},select:{id:true,createdAt:true}}):null;
    if(cursor!==undefined&&!anchor) throw invalid();
    const rows=await db.riskAlert.findMany({where:anchor?{OR:[{createdAt:{lt:anchor.createdAt}},{createdAt:anchor.createdAt,id:{lt:anchor.id}}]}:{},orderBy:[{createdAt:'desc'},{id:'desc'}],take:limit+1,include:{assessment:true}});
    const data=rows.slice(0,limit);
    res.json({success:true,data,page:{limit,nextCursor:rows.length>limit?data[data.length-1].id:null}});
  });
  return router;
}
