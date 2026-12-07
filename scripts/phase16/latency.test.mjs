import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {setTimeout as wait} from 'node:timers/promises';
test('synthetic delayed dependency times out and recovers on an idempotent GET',async()=>{
  const server=createServer(async(req,res)=>{if(req.url==='/slow')await wait(250);res.end('ready');});
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
  try{const url=`http://127.0.0.1:${server.address().port}`;await assert.rejects(fetch(url+'/slow',{signal:AbortSignal.timeout(50)}),{name:'TimeoutError'});const result=await fetch(url+'/ready',{signal:AbortSignal.timeout(3000)});assert.equal(result.status,200);assert.equal(await result.text(),'ready');}finally{server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
});
