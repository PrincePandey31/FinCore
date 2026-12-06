import { randomUUID } from 'node:crypto';
import { describe,it,expect } from 'vitest';
import { assertFunds,parseTransfer } from '../src/modules/transfer/validation.js';
const body=()=>({intentId:randomUUID(),sourceWalletId:randomUUID(),destinationWalletId:randomUUID(),confirmationId:randomUUID(),currency:'INR',amountMinor:'123'});
describe('transfer input and exact money',()=>{
 it('normalizes UUIDs and separates confirmation from intent',()=>{const b=body();const x=parseTransfer(b,b.intentId.toUpperCase());expect(x.key).toBe(b.intentId);expect(x.intent).not.toHaveProperty('confirmationId');});
 it('rejects missing, mismatched or invalid idempotency keys',()=>{const b=body();for(const k of [undefined,randomUUID(),'abc'])expect(()=>parseTransfer(b,k)).toThrow();});
 it('rejects extra keys, self-transfer and wrong currency',()=>{const b=body();for(const x of [{...b,customerId:randomUUID()},{...b,destinationWalletId:b.sourceWalletId},{...b,currency:'USD'}])expect(()=>parseTransfer(x,b.intentId)).toThrow();});
 it('rejects noncanonical, zero, negative and overflowing money',()=>{const b=body();for(const a of [0,1,'0','-1','01','1.2','9223372036854775808'])expect(()=>parseTransfer({...b,amountMinor:a},b.intentId)).toThrow();});
 it('uses exact integer comparisons including above JS safe range',()=>{expect(assertFunds('9007199254740993','9007199254740993')).toBe(true);expect(assertFunds('9007199254740992','9007199254740993')).toBe(false);expect(assertFunds('-1','1')).toBe(false);});
});
