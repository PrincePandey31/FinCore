import { uuid } from '../identity/crypto.js';
import { invalid, parseIntent } from '../identity/service.js';
import { exactBody } from '../wallet/validation.js';
export function parseTransfer(body:unknown,key:unknown) {
  const b=exactBody(body,['intentId','sourceWalletId','destinationWalletId','currency','amountMinor','confirmationId']);
  const {confirmationId,...raw}=b;
  const intent=parseIntent(raw);
  if(intent.currency!=='INR'||!uuid(confirmationId)||!uuid(key)||key.toLowerCase()!==intent.intentId) throw invalid();
  return {intent,confirmationId:confirmationId.toLowerCase(),key:intent.intentId};
}
export type TransferRequest=ReturnType<typeof parseTransfer>;
export function assertFunds(available:string,amount:string) {
  return BigInt(available)>=BigInt(amount);
}
