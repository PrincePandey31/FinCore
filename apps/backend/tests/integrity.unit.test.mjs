import {test} from 'node:test';
import assert from 'node:assert/strict';
import {FinancialModel, seededRandom} from './support/financial-model.ts';

test('seeded sequences are reproducible',()=>{
  const a=seededRandom(12026), b=seededRandom(12026);
  assert.deepEqual(Array.from({length:100},()=>a(99)),Array.from({length:100},()=>b(99)));
  assert.throws(()=>seededRandom(0));
});
test('reservation changes available funds only',()=>{
  const model=new FinancialModel([1000n,0n]);
  model.reserve('p',0,1,400n);
  assert.deepEqual(model.snapshot(0),{ledger:1000n,reserved:400n,available:600n});
  model.assertInvariant();
});
test('settlement and failure conserve funds',()=>{
  const model=new FinancialModel([1000n,0n]);
  model.reserve('a',0,1,400n);model.reserve('b',0,1,300n);
  model.complete('a','SETTLED');model.complete('b','FAILED');
  assert.deepEqual(model.snapshot(0),{ledger:600n,reserved:0n,available:600n});
  assert.equal(model.snapshot(1).ledger,400n);model.assertInvariant();
});
test('identical retries cannot reserve or settle twice',()=>{
  const model=new FinancialModel([1000n,0n]);
  model.reserve('p',0,1,500n);model.reserve('p',0,1,500n);
  model.complete('p','SETTLED');model.complete('p','SETTLED');
  assert.equal(model.snapshot(0).ledger,500n);
  assert.throws(()=>model.reserve('p',0,1,501n));assert.throws(()=>model.complete('p','FAILED'));
});
test('full refund is exact and idempotent',()=>{
  const model=new FinancialModel([1000n,0n]);
  model.reserve('p',0,1,500n);model.complete('p','SETTLED');model.refund('p');model.refund('p');
  assert.equal(model.snapshot(0).ledger,1000n);assert.equal(model.snapshot(1).ledger,0n);model.assertInvariant();
});
test('reserved funds cannot be spent or refunded',()=>{
  const model=new FinancialModel([1000n,0n,0n]);
  model.reserve('a',0,1,500n);model.complete('a','SETTLED');model.reserve('b',1,2,1n);
  assert.throws(()=>model.refund('a'));assert.throws(()=>model.transfer(0,2,501n));
  model.assertInvariant();
});
test('integer precision survives balances above Number.MAX_SAFE_INTEGER',()=>{
  const model=new FinancialModel([9223372036854775807n,0n]);model.transfer(0,1,1n);
  assert.equal(model.snapshot(0).ledger,9223372036854775806n);model.assertInvariant();
});
test('five seeded workloads conserve funds through 2500 operations',()=>{
  for(const seed of [1,17,12026,99991,4294967295]){
    const next=seededRandom(seed),model=new FinancialModel([10000n,10000n,10000n]);
    for(let i=0;i<500;i++){
      const from=next(3),to=(from+1+next(2))%3,amount=BigInt(1+next(200));
      if(model.snapshot(from).available>=amount){
        if(next(2)===0)model.transfer(from,to,amount);
        else {const id=`${seed}-${i}`;model.reserve(id,from,to,amount);const result=next(3)===0?'FAILED':'SETTLED';model.complete(id,result);if(result==='SETTLED'&&next(4)===0)model.refund(id);}
      }
      model.assertInvariant();
    }
  }
});
