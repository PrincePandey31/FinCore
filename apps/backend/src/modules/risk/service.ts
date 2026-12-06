import { randomUUID } from 'node:crypto';
import type { PrismaClient } from '../../generated/prisma/client.js';
import { active,audit,denied,forbidden,IdentityError,lockedSession } from '../identity/service.js';
import { parseRiskResult,scoreRisk,type RiskFeatures,type RiskScorer } from './client.js';

export type RiskActor={id:string;userId:string;user:{role:string}};
export const canReview=(role:string)=>role==='OPERATIONS_ANALYST'||role==='PLATFORM_ADMIN';
export const notFound=()=>new IdentityError(404,'NOT_FOUND','Posted transfer or risk assessment not found');
const badLedger=()=>new IdentityError(409,'RISK_LEDGER_INVALID','Transfer ledger shape is invalid; operator review required');
const minute=60_000;

type History={priorCount10m:number;priorCount24h:number;priorCount30d:number;recentAmountsMinor:string[];recipientSeen:boolean};
export async function buildFeatures(db:PrismaClient,transactionId:string):Promise<RiskFeatures> {
  return db.$transaction(async tx=>{
    const t=await tx.ledgerTransaction.findUnique({where:{id:transactionId},include:{entries:{include:{account:true}}}});
    if(!t||t.state!=='POSTED'||!t.reference.startsWith('transfer:v1:')) throw notFound();
    const debit=t.entries.find(e=>e.side==='DEBIT'), credit=t.entries.find(e=>e.side==='CREDIT');
    if(t.currency!=='INR'||t.entries.length!==2||!debit||!credit||debit.amountMinor!==credit.amountMinor||debit.amountMinor<=0n||debit.accountId===credit.accountId||!debit.account.walletId||!credit.account.walletId||debit.account.kind!=='WALLET_LIABILITY'||credit.account.kind!=='WALLET_LIABILITY'||debit.account.currency!=='INR'||credit.account.currency!=='INR') throw badLedger();
    const at=t.createdAt, from10m=new Date(at.getTime()-10*minute), from24h=new Date(at.getTime()-1440*minute), from30d=new Date(at.getTime()-43200*minute);
    const rows=await tx.$queryRaw<History[]>`
      WITH prior AS (
        SELECT t.id,t."createdAt",e."amountMinor",
          EXISTS (SELECT 1 FROM "LedgerEntry" c WHERE c."transactionId"=t.id AND c."accountId"=${credit.accountId}::uuid AND c.side='CREDIT') AS seen
        FROM "LedgerEntry" e JOIN "LedgerTransaction" t ON t.id=e."transactionId"
        WHERE e."accountId"=${debit.accountId}::uuid AND e.side='DEBIT' AND t.state='POSTED'
          AND t.reference LIKE 'transfer:v1:%' AND t.currency='INR'
          AND t."createdAt">=${from30d} AND (t."createdAt",t.id)<(${at},${t.id}::uuid)
      )
      SELECT count(*) FILTER (WHERE "createdAt">=${from10m})::int AS "priorCount10m",
             count(*) FILTER (WHERE "createdAt">=${from24h})::int AS "priorCount24h",
             count(*)::int AS "priorCount30d",
             ARRAY(SELECT "amountMinor"::text FROM prior ORDER BY "createdAt" DESC,id DESC LIMIT 100) AS "recentAmountsMinor",
             COALESCE(bool_or(seen),false) AS "recipientSeen"
      FROM prior`;
    if(!rows[0]) throw badLedger();
    return {currency:'INR',amountMinor:debit.amountMinor.toString(),...rows[0]};
  },{isolationLevel:'RepeatableRead',maxWait:5000,timeout:10000});
}
export async function assessTransfer(db:PrismaClient,actor:RiskActor,transactionId:string,scorer:RiskScorer=scoreRisk) {
  if(!canReview(actor.user.role)) throw forbidden();
  const previous=await db.riskAssessment.findUnique({where:{transactionId},include:{alert:true}});
  if(previous) return {replayed:true,data:previous};
  const features=await buildFeatures(db,transactionId);
  const result=parseRiskResult({success:true,data:await scorer(features)},features);
  return db.$transaction(async tx=>{
    const session=await lockedSession(tx,actor.id);
    if(!session||!active(session)||session.userId!==actor.userId) throw denied();
    if(!canReview(session.user.role)) throw forbidden();
    const created=await tx.riskAssessment.createMany({data:[{id:randomUUID(),transactionId,features,...result}],skipDuplicates:true});
    const row=await tx.riskAssessment.findUniqueOrThrow({where:{transactionId}});
    if(created.count===1){
      await audit(tx,actor.userId,'RISK_ASSESSED',row.id);
      if(row.level==='HIGH'||row.level==='CRITICAL'){
        const alert=await tx.riskAlert.create({data:{assessmentId:row.id}});
        await audit(tx,actor.userId,'RISK_ALERT_CREATED',alert.id);
      }
    }
    return {replayed:created.count===0,data:await tx.riskAssessment.findUniqueOrThrow({where:{transactionId},include:{alert:true}})};
  },{isolationLevel:'ReadCommitted',maxWait:5000,timeout:10000});
}
