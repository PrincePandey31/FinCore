import { uuid } from '../identity/crypto.js';
import { invalid } from '../identity/service.js';
export function exactBody(value: unknown, keys: string[]) {
  if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).sort().join(',') !== keys.slice().sort().join(',')) throw invalid();
  return value as Record<string, unknown>;
}
export function cleanText(value: unknown, min=1, max=100) {
  if (typeof value !== 'string' || /[\x00-\x1f\x7f]/.test(value)) throw invalid();
  const text=value.trim();
  if (text.length<min || text.length>max) throw invalid();
  return text;
}
export function id(value: unknown) { if (!uuid(value)) throw invalid(); return value.toLowerCase(); }
export function currency(value: unknown): "INR" { if (value!=='INR') throw invalid(); return value; }
export function page(query: Record<string, unknown>, extra: string[] = []) {
  if (Object.keys(query).some(k=>!['limit','cursor',...extra].includes(k))) throw invalid();
  const raw=query.limit??'20';
  if (typeof raw!=='string'||!/^[1-9][0-9]?$|^100$/.test(raw)||Number(raw)>100) throw invalid();
  const cursor=query.cursor;
  if (cursor!==undefined && (typeof cursor!=='string'||cursor.length>512)) throw invalid();
  return {limit:Number(raw),cursor:cursor as string|undefined};
}
export function slicePage<T>(rows:T[],limit:number, cursor:(row:T)=>string) {
  const data=rows.slice(0,limit);
  return {data,page:{limit,nextCursor:rows.length>limit?cursor(data[data.length-1]):null}};
}
export function iso(value:unknown) {
  if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value)) throw invalid();
  const d=new Date(value);
  if(!Number.isFinite(d.getTime())||d.toISOString()!==value||d.getUTCFullYear()<1970) throw invalid();
  return d;
}
export function historyCursor(walletId:string,createdAt:Date,transactionId:string) {
  return Buffer.from(JSON.stringify([walletId,createdAt.toISOString(),transactionId])).toString('base64url');
}
export function parseHistoryCursor(value:string|undefined,walletId:string) {
  if(value===undefined) return null;
  try {
    if(!/^[A-Za-z0-9_-]+$/.test(value)) throw invalid();
    const x:unknown=JSON.parse(Buffer.from(value,'base64url').toString('utf8'));
    if(!Array.isArray(x)||x.length!==3||x[0]!==walletId) throw invalid();
    return {createdAt:iso(x[1]),id:id(x[2])};
  } catch {throw invalid();}
}
export function balanceAmounts(credits:string,debits:string,reserved:string) {
  const ledger=BigInt(credits)-BigInt(debits), hold=BigInt(reserved);
  return {ledgerBalanceMinor:ledger.toString(),reservedBalanceMinor:hold.toString(),availableBalanceMinor:(ledger-hold).toString()};
}

