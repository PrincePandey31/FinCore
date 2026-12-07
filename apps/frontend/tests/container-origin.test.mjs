import { test } from 'node:test';
import assert from 'node:assert/strict';
import { apiBase, ApiClient } from '../src/lib/api.ts';
test('standalone server rendering uses a harmless loopback fallback',()=>{
  assert.equal(apiBase('same-origin'),'http://localhost:8080');
});
test('browser requests use the gateway origin',async()=>{
  globalThis.window={location:{origin:'http://127.0.0.1:8080'}};
  try {
    const client=new ApiClient('same-origin',async(url)=>{
      assert.equal(url,'http://127.0.0.1:8080/api/v1/auth/login');
      return Response.json({success:true,data:{challengeId:'demo'}});
    });
    await client.post('/auth/login',{},true);
  } finally {delete globalThis.window;}
});
test('same-origin does not bypass the HTTPS guard',()=>{
  globalThis.window={location:{origin:'http://example.invalid'}};
  try {assert.throws(()=>apiBase('same-origin'));} finally {delete globalThis.window;}
});
test('existing split-port local and remote HTTPS configurations remain valid',()=>{
  assert.equal(apiBase('http://127.0.0.1:5000'),'http://127.0.0.1:5000');
  assert.equal(apiBase('https://example.invalid'),'https://example.invalid');
  assert.throws(()=>apiBase('http://example.invalid'));
});
