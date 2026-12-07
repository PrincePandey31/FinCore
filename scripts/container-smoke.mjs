import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
const base='http://127.0.0.1:8081';
async function request(path,{method='GET',body,token,status=200}={}) {
  const headers={Accept:'application/json'};
  if(body!==undefined) headers['Content-Type']='application/json';
  if(token) headers.Authorization=`Bearer ${token}`;
  const r=await fetch(base+path,{method,headers,body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(15000),redirect:'error'});
  assert.equal(r.status,status,`${method} ${path}: expected ${status}, received ${r.status}`);
  return status===204?null:r.json();
}
for(let i=0;;i++) {
  try {assert.equal((await request('/ready')).status,'ready');break;}
  catch(e){if(i>=59)throw e;await delay(3000);}
}
const root=fileURLToPath(new URL('../',import.meta.url));
function docker(...args) {
  const result=spawnSync('docker',args,{cwd:root,encoding:'utf8',timeout:20000,windowsHide:true});
  assert.equal(result.status,0,`Docker verification command failed: ${args[0]}`);
  return result.stdout.trim();
}
const compose=['compose','--env-file','deploy/phase14/.env','-f','deploy/phase14/compose.yml'];
for(const service of ['postgres','redis','migrate','api','frontend','analytics','gateway']) {
  const id=docker(...compose,'ps','--all','--quiet',service);
  assert.ok(id,`${service} is missing`);
  const [details]=JSON.parse(docker('inspect',id));
  if(service==='migrate') {
    assert.equal(details.State.Status,'exited');assert.equal(details.State.ExitCode,0);
  } else {
    if(service==='gateway') {
      for(let i=0; i<15 && JSON.parse(docker('inspect',id))[0].State.Health?.Status!=='healthy'; i++) await delay(2000);
      assert.equal(JSON.parse(docker('inspect',id))[0].State.Health?.Status,'healthy');
    } else assert.equal(details.State.Health?.Status,'healthy',`${service} not healthy`);
  }
  const bindings=details.HostConfig.PortBindings??{};
  if(service==='gateway') {
    assert.deepEqual(Object.keys(bindings),['8080/tcp']);
    assert.deepEqual(bindings['8080/tcp'],[{HostIp:'127.0.0.1',HostPort:'8081'}]);
  } else assert.equal(Object.keys(bindings).length,0,`${service} publishes a port`);
  if(['api','frontend','analytics','gateway'].includes(service)) {
    assert.notEqual(docker(...compose,'exec','-T',service,'id','-u'),'0',`${service} runs as root`);
  }
  if(service==='postgres'||service==='redis') {
    const destination=service==='postgres'?'/var/lib/postgresql/data':'/data';
    assert.ok(details.Mounts.some(m=>m.Type==='volume'&&m.Destination===destination));
  }
}
for(const network of ['web','data','analytics']) {
  const [details]=JSON.parse(docker('network','inspect',`fincore-sandbox_${network}`));
  assert.equal(details.Internal,true);
}
console.log('PASS: private ports, internal networks, migration, non-root application containers and persistent volumes');
assert.equal((await request('/health')).service,'fincore-api');
const page=await fetch(base,{signal:AbortSignal.timeout(15000)});
assert.equal(page.status,200);assert.match(await page.text(),/FinCore/i);
const email=`smoke-${randomUUID()}@example.invalid`,password=randomUUID();
const api='/api/v1';
const post=(path,body,status=200,token)=>request(api+path,{method:'POST',body,status,token});
await post('/auth/register',{email,password,name:'Container smoke test'},201);
const challenge=(await post('/auth/login',{email,password},202)).data;
assert.ok(challenge.simulationCode);
const token=(await post('/auth/mfa/verify',{challengeId:challenge.challengeId,code:challenge.simulationCode})).data.accessToken;
const me=await request(api+'/auth/me',{token});assert.equal(me.data.role,'CUSTOMER');
const wallet=(await post('/wallets',{currency:'INR'},201,token)).data;
const balance=await request(api+`/wallets/${wallet.id}/balance`,{token});
assert.equal(balance.data.availableBalanceMinor,'0');
const result=await post('/analytics/interest',{principal:'10000',annualRate:'12',months:12,method:'simple'},200,token);
assert.equal(result.success,true);
await request(api+'/operations/payments',{token,status:403});
await post('/auth/logout',undefined,204,token);
await request(api+'/auth/me',{token,status:401});
console.log('PASS: gateway, readiness, frontend HTML, registration, MFA, wallet, analytics, staff authorization and logout');
console.log('Synthetic smoke customer retained; no financial funds created. Browser UI and provider settlement require separate verification.');
