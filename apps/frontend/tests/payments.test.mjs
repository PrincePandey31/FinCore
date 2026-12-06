import { test } from 'node:test';
import assert from 'node:assert/strict';
import { paymentStatus, settlementAccess } from '../src/lib/payment.ts';
import { ApiClient } from '../src/lib/api.ts';
test('pending clearly distinguishes reserved from sent',()=>assert.match(paymentStatus('PENDING').detail,/not yet sent/));
test('success and failure have distinct plain-language descriptions',()=>{assert.match(paymentStatus('SETTLED').detail,/sent/);assert.match(paymentStatus('FAILED').detail,/returned/);});
test('only finance and platform admins see settlement actions',()=>{for(const role of ['CUSTOMER','OPERATIONS_ANALYST','SUPPORT_AGENT'])assert.equal(settlementAccess(role),false);assert.equal(settlementAccess('FINANCE_ADMIN'),true);assert.equal(settlementAccess('PLATFORM_ADMIN'),true);});
test('browser transport is bound to globalThis',async()=>{const api=new ApiClient('http://127.0.0.1:5000',function(url,opts){assert.equal(this,globalThis);return Promise.resolve(new Response(JSON.stringify({success:true,data:{id:'test'}}),{status:201,headers:{'Content-Type':'application/json'}}));});assert.equal((await api.post('/auth/register',{},true)).data.id,'test');});
test('payment retry preserves key and payload',async()=>{const calls=[];const api=new ApiClient('http://localhost:5000',async(url,opts)=>{calls.push([url,opts.headers['Idempotency-Key'],opts.body]);return new Response(JSON.stringify({success:true,data:{state:'PENDING'}}),{status:200,headers:{'Content-Type':'application/json'}});});api.setSession({accessToken:'access',refreshToken:'refresh',expiresIn:300});const body={intentId:'same',amountMinor:'500'};await api.post('/payments',body,false,'same');await api.post('/payments',body,false,'same');assert.deepEqual(calls[0],calls[1]);});
