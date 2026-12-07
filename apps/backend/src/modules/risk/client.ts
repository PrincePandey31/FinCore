import { analyticsOrigin } from '../../config/container-mode.js';
import { IdentityError } from '../identity/service.js';

export type RiskFeatures = {
  currency:'INR'; amountMinor:string; priorCount10m:number; priorCount24h:number;
  priorCount30d:number; recentAmountsMinor:string[]; recipientSeen:boolean;
};
const points = {BURST_VELOCITY:30, DAILY_VELOCITY:20, LARGE_AMOUNT:30, AMOUNT_ANOMALY:35, NEW_RECIPIENT:15} as const;
export type ReasonCode = keyof typeof points;
export type RiskLevel = 'LOW'|'MEDIUM'|'HIGH'|'CRITICAL';
export type RiskResult = {policyVersion:string; score:number; level:RiskLevel; reasons:{code:ReasonCode;points:number}[]; baselineReady:boolean};
export type RiskScorer = (features:RiskFeatures)=>Promise<RiskResult>;
export const levelFor = (score:number):RiskLevel => score>=80?'CRITICAL':score>=60?'HIGH':score>=30?'MEDIUM':'LOW';
const unavailable = () => new IdentityError(503,'RISK_UNAVAILABLE','Risk analysis service unavailable; retry assessment later');
const malformed = () => new IdentityError(502,'RISK_RESPONSE_INVALID','Risk service returned an invalid response');
function object(value:unknown):Record<string,unknown> {
  if (!value || typeof value!=='object'||Array.isArray(value)) throw malformed();
  return value as Record<string,unknown>;
}
export function parseRiskResult(value:unknown,features:RiskFeatures):RiskResult {
  const root=object(value), data=object(root.data);
  if(root.success!==true || data.policyVersion!=='risk-v1' || typeof data.score!=='number' || !Number.isInteger(data.score) || data.score<0 || data.score>100 || data.level!==levelFor(data.score) || data.baselineReady!==(features.recentAmountsMinor.length>=5) || !Array.isArray(data.reasons)||data.reasons.length>5) throw malformed();
  const used=new Set<string>();
  const reasons=data.reasons.map((item:unknown)=>{
    const reason=object(item);
    if(typeof reason.code!=='string'||!Object.hasOwn(points,reason.code)||used.has(reason.code)) throw malformed();
    const code=reason.code as ReasonCode;
    if(reason.points!==points[code]) throw malformed();
    used.add(code);
    return {code,points:points[code]};
  });
  if(Math.min(100,reasons.reduce((sum,r)=>sum+r.points,0))!==data.score) throw malformed();
  return {policyVersion:'risk-v1',score:data.score,level:levelFor(data.score),reasons,baselineReady:data.baselineReady as boolean};
}
export async function scoreRisk(features:RiskFeatures,fetcher:typeof fetch=fetch):Promise<RiskResult> {
  const controller=new AbortController();
  const timer=setTimeout(()=>controller.abort(),3000);
  try {
    let response:Response;
    try {
      response=await fetcher(analyticsOrigin()+'/v1/risk/score',{
        method:'POST',headers:{'Content-Type':'application/json','Accept':'application/json'},
        body:JSON.stringify(features),signal:controller.signal,redirect:'error'
      });
    } catch {throw unavailable();}
    if(!response.ok||!response.body||response.headers.get('content-type')?.split(';')[0].trim()!=='application/json') {
      await response.body?.cancel().catch(()=>{});
      throw response.ok?malformed():unavailable();
    }
    const reader=response.body.getReader(),chunks:Buffer[]=[];
    let total=0;
    try {
      while(true) {
        const {done,value}=await reader.read();
        if(done) break;
        total+=value.byteLength;
        if(total>16384) throw malformed();
        chunks.push(Buffer.from(value));
      }
      return parseRiskResult(JSON.parse(Buffer.concat(chunks).toString('utf8')),features);
    } catch(err) {
      if(controller.signal.aborted) throw unavailable();
      if(err instanceof IdentityError) throw err;
      throw malformed();
    } finally {
      await reader.cancel().catch(()=>{});
      reader.releaseLock();
    }
  } finally {clearTimeout(timer);controller.abort();}
}
