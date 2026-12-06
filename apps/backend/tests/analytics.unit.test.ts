import { describe,it,expect,vi } from 'vitest';
import { requestAnalytics,readAnalyticsJson,boundedChunks,MAX_RESPONSE_BYTES } from '../src/modules/analytics/client.js';
const signal=()=>new AbortController().signal;
const json=()=>Response.json({success:true,data:{total:'11200.00'}});
const fetchWith=(response:Response)=>vi.fn(async()=>response);

describe('FinCore analytics bridge',()=>{
  it('uses fixed local endpoint and does not forward authorization',async()=>{
    const transport=fetchWith(json());
    const response=await requestAnalytics('interest',{principal:'10000'},signal(),transport);
    expect(transport).toHaveBeenCalledWith('http://127.0.0.1:8000/v1/interest',expect.objectContaining({method:'POST',redirect:'error',headers:{'Content-Type':'application/json','Accept':'application/json'}}));
    expect(await readAnalyticsJson(response)).toEqual({success:true,data:{total:'11200.00'}});
  });
  it('maps upstream validation errors without exposing details',async()=>{
    await expect(requestAnalytics('emi',{},signal(),fetchWith(new Response('private upstream error',{status:422})))).rejects.toMatchObject({status:400,code:'INVALID_INPUT'});
  });
  it('handles network failure',async()=>{
    const transport=vi.fn(async()=>{throw new Error('connection refused');});
    await expect(requestAnalytics('fee',{},signal(),transport)).rejects.toMatchObject({status:503});
  });
  it('rejects incorrect upstream content type',async()=>{
    await expect(requestAnalytics('fee',{},signal(),fetchWith(new Response('not JSON')))).rejects.toMatchObject({status:502});
  });
  it('streams NDJSON bytes',async()=>{
    const response=await requestAnalytics('amortization',{},signal(),fetchWith(new Response('{"month":1}\n',{headers:{'content-type':'application/x-ndjson'}})));
    let text='';for await(const chunk of boundedChunks(response)) text+=Buffer.from(chunk).toString();
    expect(text).toBe('{"month":1}\n');
  });
  it('limits responses and validates JSON envelope',async()=>{
    await expect(readAnalyticsJson(new Response('x'.repeat(MAX_RESPONSE_BYTES+1)))).rejects.toMatchObject({status:502});
    await expect(readAnalyticsJson(Response.json({internal:'unexpected'}))).rejects.toMatchObject({status:502});
  });
  it('rejects malformed or oversized requests before contacting service',async()=>{
    const transport=fetchWith(json());
    await expect(requestAnalytics('fee',[],signal(),transport)).rejects.toMatchObject({status:400});
    await expect(requestAnalytics('fee',{x:'x'.repeat(65537)},signal(),transport)).rejects.toMatchObject({status:400});
    expect(transport).not.toHaveBeenCalled();
  });
});
