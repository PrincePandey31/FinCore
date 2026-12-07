import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
const input=process.argv[2]??'http://127.0.0.1:8081';const u=new URL(input);
assert.ok((u.protocol==='https:'&&/^[a-z0-9-]+\.[a-z0-9-]+\.ts\.net$/.test(u.hostname)&&!u.port)||(u.protocol==='http:'&&u.hostname==='127.0.0.1'&&u.port==='8081'),'Only local gateway or explicit Tailscale HTTPS URL');
assert.ok(!u.username&&!u.password&&u.pathname==='/'&&!u.search&&!u.hash,'Supply origin only');
const base=u.origin;let token;
async function req(path,status,method='GET',body,auth){const headers={Accept:'application/json'};if(body!==undefined)headers['Content-Type']='application/json';if(auth)headers.Authorization=`Bearer ${auth}`;const r=await fetch(base+path,{method,headers,body:body===undefined?undefined:JSON.stringify(body),redirect:'error',signal:AbortSignal.timeout(20000)});assert.equal(r.status,status,`${method} ${path}: HTTP ${r.status}; expected ${status}`);return status===204?null:r.json();}
try {
 assert.equal((await req('/health',200)).service,'fincore-api');assert.equal((await req('/ready',200)).status,'ready');
 const page=await fetch(base,{redirect:'error',signal:AbortSignal.timeout(20000)});assert.equal(page.status,200);assert.match(await page.text(),/FinCore/i);
 const a='/api/v1',email=`capstone-${randomUUID()}@example.invalid`,password=randomUUID();
 await req(a+'/auth/register',201,'POST',{name:'Capstone synthetic',email,password});
 const challenge=(await req(a+'/auth/login',202,'POST',{email,password})).data;assert.ok(challenge.simulationCode);
 token=(await req(a+'/auth/mfa/verify',200,'POST',{challengeId:challenge.challengeId,code:challenge.simulationCode})).data.accessToken;
 const wallet=(await req(a+'/wallets',201,'POST',{currency:'INR'},token)).data;
 const balance=await req(a+`/wallets/${wallet.id}/balance`,200,'GET',undefined,token);assert.equal(balance.data.availableBalanceMinor,'0');
 const statement=await req(a+`/wallets/${wallet.id}/statement`,200,'GET',undefined,token);assert.equal(statement.walletId,wallet.id);assert.equal(statement.totals.netMinor,'0');assert.equal(statement.scope,'page');
 await req(a+`/wallets/${wallet.id}/statement`,401);await req(a+'/operations/payments',403,'GET',undefined,token);
 await req(a+'/auth/logout',204,'POST',undefined,token);await req(a+'/auth/me',401,'GET',undefined,token);token=undefined;
 console.log('PASS: '+base+' health, page, registration, login, simulated MFA, zero wallet, statement, role checks and logout. Synthetic records retained.');
}finally{if(token){try{await req('/api/v1/auth/logout',204,'POST',undefined,token);}catch{console.error('Warning: synthetic session cleanup failed; session expires normally.');}}}
