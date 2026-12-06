import {describe,it,expect} from 'vitest';
import {levelFor,parseRiskResult,scoreRisk,type RiskFeatures} from '../src/modules/risk/client.js';

const features:RiskFeatures={currency:'INR',amountMinor:'10000',priorCount10m:0,priorCount24h:0,priorCount30d:0,recentAmountsMinor:[],recipientSeen:false};
const good={success:true,data:{policyVersion:'risk-v1',score:15,level:'LOW',reasons:[{code:'NEW_RECIPIENT',points:15}],baselineReady:false}};
const response=(value:unknown)=>new Response(JSON.stringify(value),{headers:{'Content-Type':'application/json'}});

describe('risk client',()=>{
  it('classifies the boundary scores',()=>{
    expect([0,29,30,59,60,79,80,100].map(levelFor)).toEqual(['LOW','LOW','MEDIUM','MEDIUM','HIGH','HIGH','CRITICAL','CRITICAL']);
  });
  it('accepts a coherent result',()=>expect(parseRiskResult(good,features)).toEqual(good.data));
  it('rejects an incorrect level or score',()=>{
    expect(()=>parseRiskResult({...good,data:{...good.data,level:'HIGH'}},features)).toThrow();
    expect(()=>parseRiskResult({...good,data:{...good.data,score:16}},features)).toThrow();
  });
  it('rejects duplicate, unknown and modified reason codes',()=>{
    for(const reasons of [[...good.data.reasons,...good.data.reasons],[{code:'OTHER',points:15}],[{code:'NEW_RECIPIENT',points:14}]]){
      expect(()=>parseRiskResult({...good,data:{...good.data,reasons}},features)).toThrow();
    }
  });
  it('rejects incorrect policy or baseline metadata',()=>{
    expect(()=>parseRiskResult({...good,data:{...good.data,policyVersion:'unknown'}},features)).toThrow();
    expect(()=>parseRiskResult({...good,data:{...good.data,baselineReady:true}},features)).toThrow();
  });
  it('uses a fixed destination without forwarding credentials',async()=>{
    const fake:typeof fetch=async(url,options)=>{
      expect(url).toBe('http://127.0.0.1:8000/v1/risk/score');
      expect(options?.redirect).toBe('error');
      expect(new Headers(options?.headers).has('authorization')).toBe(false);
      expect(JSON.parse(String(options?.body))).toEqual(features);
      return response(good);
    };
    expect(await scoreRisk(features,fake)).toEqual(good.data);
  });
  it('rejects network failures and unsuccessful responses',async()=>{
    await expect(scoreRisk(features,async()=>{throw new Error('offline');})).rejects.toMatchObject({status:503});
    await expect(scoreRisk(features,async()=>new Response('',{status:500}))).rejects.toMatchObject({status:503});
  });
  it('rejects oversized, invalid JSON and incorrect content types',async()=>{
    for(const r of [new Response('x'.repeat(16385),{headers:{'Content-Type':'application/json'}}),new Response('{',{headers:{'Content-Type':'application/json'}}),new Response('text')]){
      await expect(scoreRisk(features,async()=>r)).rejects.toMatchObject({status:502});
    }
  });
});
