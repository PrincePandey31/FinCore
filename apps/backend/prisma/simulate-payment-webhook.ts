import 'dotenv/config';
import { loadIdentityConfig } from '../src/modules/identity/crypto.js';
import { parseEvent, providerKey, signEvent } from '../src/modules/payment/provider.js';

async function main() {
  const [paymentId,outcome,eventId=paymentId]=process.argv.slice(2);
  if(!paymentId||!outcome) throw new Error('Usage: npm run demo:payment-webhook -- PAYMENT_UUID SETTLED|FAILED [EVENT_UUID]');
  const config=loadIdentityConfig();
  const event=parseEvent({paymentId,eventId,outcome,timestamp:Math.floor(Date.now()/1000)});
  const response=await fetch('http://127.0.0.1:5000/api/v1/webhooks/simulated-payments',{
    method:'POST',headers:{'Content-Type':'application/json','X-Payment-Signature':signEvent(providerKey(config.secret),event)},body:JSON.stringify(event),redirect:'error',signal:AbortSignal.timeout(20000)
  });
  const result=await response.json();
  console.log(JSON.stringify(result,null,2));
  if(!response.ok) process.exitCode=1;
}
main().catch(e=>{console.error(e instanceof Error?e.message:'Webhook request failed');process.exitCode=1;});
