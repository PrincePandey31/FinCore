// Requires the actual Python service running on 127.0.0.1:8000.
import { describe,it,expect } from 'vitest';
import { requestAnalytics,readAnalyticsJson,boundedChunks } from '../src/modules/analytics/client.js';
const signal=()=>AbortSignal.timeout(5000);
const loan={principal:'100000',annualRate:'12',months:12};
describe('Live FastAPI calculation transport',()=>{
  it('gets a real EMI result',async()=>{
    const result=await readAnalyticsJson(await requestAnalytics('emi',loan,signal()));
    expect(result).toMatchObject({success:true,data:{emi:'8884.88'}});
  });
  it('streams a real amortization schedule',async()=>{
    const response=await requestAnalytics('amortization',loan,signal());
    let body='';for await(const chunk of boundedChunks(response)) body+=Buffer.from(chunk).toString('utf8');
    const rows=body.trim().split('\n').map(line=>JSON.parse(line));
    expect(rows).toHaveLength(12);expect(rows.at(-1)).toMatchObject({closing:'0.00'});
  });
  it('maps real validation errors',async()=>{
    await expect(requestAnalytics('emi',{...loan,principal:100},signal())).rejects.toMatchObject({status:400});
  });
});
