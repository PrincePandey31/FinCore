import {test} from 'node:test';
import assert from 'node:assert/strict';
import {statementPage} from '../src/modules/wallet/statement.ts';
test('empty page has exact zero totals',()=>assert.deepEqual(statementPage('w',[],{limit:20,nextCursor:null}).totals,{debitMinor:'0',creditMinor:'0',netMinor:'0'}));
test('uses exact paise beyond Number precision',()=>assert.equal(statementPage('w',[{debitMinor:'9007199254740993',creditMinor:'9007199254740994'}],{limit:1,nextCursor:'next'}).totals.netMinor,'1'));
test('keeps pagination and does not call partial data a full statement',()=>{const r=statementPage('w',[{debitMinor:'2',creditMinor:'0'}],{limit:1,nextCursor:'next'});assert.equal(r.scope,'page');assert.equal(r.page.nextCursor,'next');assert.equal(r.totals.netMinor,'-2');});
