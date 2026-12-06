import {describe,it,expect} from 'vitest';
import {randomUUID} from 'node:crypto';
import {balanceAmounts,cleanText,currency,exactBody,historyCursor,parseHistoryCursor,iso,page,slicePage} from '../src/modules/wallet/validation.js';
describe('wallet validation and exact money',()=>{
  it('subtracts debits and active holds without clamping negative results',()=>{
    expect(balanceAmounts('500000','12500','10000')).toEqual({ledgerBalanceMinor:'487500',reservedBalanceMinor:'10000',availableBalanceMinor:'477500'});
    expect(balanceAmounts('1','3','4').availableBalanceMinor).toBe('-6');
  });
  it('preserves values beyond JavaScript safe integer limits',()=>{
    expect(balanceAmounts('9223372036854775808','1','2').availableBalanceMinor).toBe('9223372036854775805');
  });
  it('rejects unknown fields, unsupported currencies and invalid names',()=>{
    expect(()=>exactBody({name:'Demo',role:'ADMIN'},['name'])).toThrow();expect(()=>currency('USD')).toThrow();expect(()=>cleanText('  ',2)).toThrow();expect(()=>cleanText('a\nb')).toThrow();expect(cleanText(' Demo ')).toBe('Demo');
  });
  it('validates bounded pagination and emits next cursor only when needed',()=>{
    expect(page({})).toEqual({limit:20,cursor:undefined});for(const limit of ['0','101','-1','1.5','01'])expect(()=>page({limit})).toThrow();expect(()=>page({limit:['1','2']})).toThrow();
    expect(slicePage(['a','b'],1,x=>x)).toEqual({data:['a'],page:{limit:1,nextCursor:'a'}});expect(slicePage(['a'],1,x=>x).page.nextCursor).toBeNull();
  });
  it('round-trips history cursors and validates their wallet and timestamps',()=>{
    const w=randomUUID(),tid=randomUUID(),t=new Date('2026-12-06T12:00:00.000Z'),c=historyCursor(w,t,tid);
    expect(parseHistoryCursor(c,w)).toEqual({createdAt:t,id:tid});expect(()=>parseHistoryCursor(c,randomUUID())).toThrow();expect(()=>parseHistoryCursor('!!!',w)).toThrow();expect(()=>iso('2026-02-30T00:00:00.000Z')).toThrow();
  });
});
