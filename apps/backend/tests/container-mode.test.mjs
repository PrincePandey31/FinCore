import { test } from 'node:test';
import assert from 'node:assert/strict';
import { containerSimulation, listenHost, analyticsOrigin } from '../src/config/container-mode.ts';
test('ordinary development remains loopback-only',()=>{
  assert.equal(containerSimulation({NODE_ENV:'development'}),false);
  assert.equal(listenHost(),'127.0.0.1');
  assert.equal(analyticsOrigin(),'http://127.0.0.1:8000');
});
test('container simulation requires both explicit switches',()=>{
  assert.equal(containerSimulation({FINCORE_CONTAINER_SIMULATION:'true',NODE_ENV:'development',AUTH_SIMULATED_MFA:'true'}),true);
  assert.throws(()=>containerSimulation({FINCORE_CONTAINER_SIMULATION:'true',NODE_ENV:'development'}));
});
test('container mode never permits production or test mode',()=>{
  for(const NODE_ENV of ['production','test',undefined]) {
    assert.throws(()=>containerSimulation({FINCORE_CONTAINER_SIMULATION:'true',NODE_ENV,AUTH_SIMULATED_MFA:'true'}));
  }
});
test('internal addresses are fixed and not user-supplied',()=>{
  const previous={...process.env};
  try {
    Object.assign(process.env,{FINCORE_CONTAINER_SIMULATION:'true',NODE_ENV:'development',AUTH_SIMULATED_MFA:'true',ANALYTICS_URL:'https://example.invalid'});
    assert.equal(listenHost(),'0.0.0.0');
    assert.equal(analyticsOrigin(),'http://analytics:8000');
  } finally {
    for(const key of ['FINCORE_CONTAINER_SIMULATION','NODE_ENV','AUTH_SIMULATED_MFA','ANALYTICS_URL']) {
      if(previous[key]===undefined) delete process.env[key]; else process.env[key]=previous[key];
    }
  }
});
