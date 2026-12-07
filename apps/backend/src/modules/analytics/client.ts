import { analyticsOrigin } from '../../config/container-mode.js';
// The microservice is intentionally local and stateless. Never forward JWTs or arbitrary URLs.
export const operations = ['interest','emi','amortization','fee','summary'] as const;
export type Operation = typeof operations[number];
export const MAX_RESPONSE_BYTES = 1024 * 1024;
export class AnalyticsError extends Error {
  constructor(public status:number, public code:string, message:string) { super(message); }
}
const unavailable = () => new AnalyticsError(503,'ANALYTICS_UNAVAILABLE','Financial calculation service unavailable');
const invalid = () => new AnalyticsError(400,'INVALID_INPUT','Invalid financial calculation input');
const upstream = () => new AnalyticsError(502,'ANALYTICS_RESPONSE_INVALID','Financial calculation service returned an invalid response');

export async function requestAnalytics(operation:Operation, input:unknown, signal:AbortSignal, fetcher:typeof fetch=fetch):Promise<Response> {
  if (!operations.includes(operation) || !input || typeof input!=='object' || Array.isArray(input)) throw invalid();
  const body=JSON.stringify(input);
  if (Buffer.byteLength(body)>65536) throw invalid();
  let response:Response;
  try {
    response=await fetcher(analyticsOrigin()+'/v1/'+operation, {
      method:'POST', headers:{'Content-Type':'application/json','Accept':operation==='amortization'?'application/x-ndjson':'application/json'},
      body, signal, redirect:'error'
    });
  } catch { throw unavailable(); }
  if (!response.ok) {
    await response.body?.cancel().catch(()=>{});
    if (response.status===422 || response.status===400) throw invalid();
    throw unavailable();
  }
  const type=response.headers.get('content-type')?.split(';')[0].trim();
  if (type!==(operation==='amortization'?'application/x-ndjson':'application/json') || !response.body) {
    await response.body?.cancel().catch(()=>{});
    throw upstream();
  }
  return response;
}

export async function* boundedChunks(response:Response):AsyncGenerator<Uint8Array> {
  if (!response.body) throw upstream();
  const reader=response.body.getReader();
  let size=0;
  try {
    while (true) {
      const {done,value}=await reader.read();
      if (done) return;
      size+=value.byteLength;
      if (size>MAX_RESPONSE_BYTES) throw upstream();
      yield value;
    }
  } finally {
    await reader.cancel().catch(()=>{});
    reader.releaseLock();
  }
}

export async function readAnalyticsJson(response:Response):Promise<Record<string,unknown>> {
  const chunks:Buffer[]=[];
  try {
    for await (const part of boundedChunks(response)) chunks.push(Buffer.from(part));
    const parsed:unknown=JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (!parsed || typeof parsed!=='object' || Array.isArray(parsed) || !('success' in parsed) || parsed.success!==true || !('data' in parsed)) throw upstream();
    return parsed as Record<string,unknown>;
  } catch (err) {
    if (err instanceof AnalyticsError) throw err;
    throw upstream();
  }
}
