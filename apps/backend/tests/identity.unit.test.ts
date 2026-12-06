import { describe,it,expect } from 'vitest';
import { randomBytes,randomUUID } from 'node:crypto';
import { hashPassword,verifyPassword,signAccess,verifyAccess } from '../src/modules/identity/crypto.js';
import { parseIntent,intentHash } from '../src/modules/identity/service.js';
const config={secret:randomBytes(32),demoMfa:true};
describe('identity primitives',()=>{
  it('salts password hashes and checks correct password',async()=>{
    const p='Long synthetic password!'; const a=await hashPassword(p),b=await hashPassword(p);
    expect(a).not.toBe(b);expect(a).not.toContain(p);expect(await verifyPassword(p,a)).toBe(true);expect(await verifyPassword('incorrect password',a)).toBe(false);
  });
  it('rejects weak passwords and malformed stored hashes',async()=>{await expect(hashPassword('short')).rejects.toThrow();expect(await verifyPassword('Long synthetic password!','bad')).toBe(false);});
  it('validates signed short-lived JWT and rejects altered signature',()=>{
    const sub=randomUUID(),sid=randomUUID();const token=signAccess(config,sub,sid,new Date(Date.now()+3600000));
    expect(verifyAccess(config,token)?.sid).toBe(sid);const [h,p,s]=token.split('.');expect(verifyAccess(config,`${h}.${p}.${s[0]==='a'?'b':'a'}${s.slice(1)}`)).toBeNull();
    expect(verifyAccess({...config,secret:randomBytes(32)},token)).toBeNull();
  });
  it('rejects expired tokens and algorithm substitution',()=>{
    const token=signAccess(config,randomUUID(),randomUUID(),new Date(Date.now()-1000));expect(verifyAccess(config,token)).toBeNull();
    const [,p,s]=token.split('.');expect(verifyAccess(config,`${Buffer.from('{"alg":"none"}').toString('base64url')}.${p}.${s}`)).toBeNull();
  });
  it('binds confirmation to exact integer amount and rejects invalid precision',()=>{
    const x={intentId:randomUUID(),sourceWalletId:randomUUID(),destinationWalletId:randomUUID(),currency:'INR',amountMinor:'50000'};
    expect(intentHash(parseIntent(x))).not.toBe(intentHash(parseIntent({...x,amountMinor:'50001'})));
    for(const amountMinor of ['0','01','-1','1.2','9223372036854775808',5])expect(()=>parseIntent({...x,amountMinor})).toThrow();
  });
});
