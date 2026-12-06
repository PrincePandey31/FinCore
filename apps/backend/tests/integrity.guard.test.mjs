import {test} from 'node:test';
import assert from 'node:assert/strict';
import {integrationFiles,testDatabase,assertLocalRedis} from './support/test-database.ts';
const url=name=>`postgresql://test:synthetic@127.0.0.1:5433/${name}`;
test('maps only explicitly named local test databases to one suite',()=>{
  for(const [suite,file] of Object.entries(integrationFiles))assert.deepEqual(testDatabase(url(`fincore_${suite}_test`)),{suite,name:`fincore_${suite}_test`,file:`tests/${file}`});
  assert.equal(testDatabase(url('fincore_payment_test')+'?schema=public').suite,'payment');
});
test('rejects development, unknown and remote databases',()=>{
  for(const value of [undefined,url('fincore_db'),url('fincore_unknown_test'),url('fincore_ledger_test').replace('127.0.0.1','example.invalid'),url('fincore_ledger_test').replace('5433','5432')])assert.throws(()=>testDatabase(value));
});
test('rejects malformed, credential-free and ambiguous connection strings',()=>{
  for(const value of ['bad',url('fincore_payment_test')+'?schema=other',url('fincore_payment_test')+'#x','postgresql://127.0.0.1:5433/fincore_payment_test'])assert.throws(()=>testDatabase(value));
});
test('restricts Redis integration tests to the local instance',()=>{
  assert.doesNotThrow(()=>assertLocalRedis(undefined));assert.doesNotThrow(()=>assertLocalRedis('redis://localhost:6379/0'));
  for(const value of ['redis://example.invalid:6379','redis://127.0.0.1:6380','redis://127.0.0.1:6379/1'])assert.throws(()=>assertLocalRedis(value));
});
