import { containerSimulation } from '../src/config/container-mode.js';
import 'dotenv/config';
import { prisma } from '../src/config/database.js';
import { uuid } from '../src/modules/identity/crypto.js';
async function main(){
 const url=new URL(process.env.DATABASE_URL??'');
 if(process.env.NODE_ENV==='production'||process.env.FINCORE_DEMO_FUND!=='YES'||!['postgresql:','postgres:'].includes(url.protocol)||!((['localhost','127.0.0.1'].includes(url.hostname)&&url.port==='5433')||(containerSimulation()&&url.hostname==='postgres'&&url.port==='5432'))||url.pathname!=='/fincore_db') throw new Error('Local synthetic funding only; explicit FINCORE_DEMO_FUND=YES required');
 const walletId=process.env.FINCORE_DEMO_WALLET;
 if(!uuid(walletId)) throw new Error('Valid FINCORE_DEMO_WALLET UUID required');
 const rows=await prisma.$queryRaw<{name:string}[]>`SELECT current_database() AS name`;
 if(rows[0]?.name!=='fincore_db') throw new Error('Unexpected database');
 const receipt=await prisma.$transaction(async tx=>{
  await tx.$queryRaw`SELECT id FROM "Wallet" WHERE id=${walletId}::uuid FOR UPDATE`;
  const w=await tx.wallet.findUnique({where:{id:walletId},include:{customer:true,account:true}});
  if(!w||!w.customer.email.endsWith('@example.invalid')||w.currency!=='INR'||!w.account||w.account.kind!=='WALLET_LIABILITY'||w.account.currency!=='INR')throw new Error('Only synthetic INR wallets with ledger accounts are supported');
  const reference='demo-funding:v1:'+w.id;
  const existing=await tx.ledgerTransaction.findUnique({where:{reference}});
  if(existing){if(existing.state!=='POSTED')throw new Error('Unexpected funding state');return existing.id;}
  const clearing=await tx.ledgerAccount.create({data:{kind:'CLEARING_ASSET',currency:'INR'}});
  const draft=await tx.ledgerTransaction.create({data:{reference,currency:'INR'}});
  await tx.ledgerEntry.createMany({data:[{transactionId:draft.id,accountId:clearing.id,side:'DEBIT',amountMinor:500000n},{transactionId:draft.id,accountId:w.account.id,side:'CREDIT',amountMinor:500000n}]});
  await tx.ledgerTransaction.update({where:{id:draft.id},data:{state:'POSTED'}});
  await tx.auditEvent.create({data:{actorRef:'local-demo-operator',action:'DEMO_WALLET_FUNDED',entityRef:draft.id}});
  return draft.id;
 },{isolationLevel:'ReadCommitted'});
 console.log('Synthetic INR 5000.00 funding receipt (once per wallet): '+receipt);
}
main().catch(e=>{console.error(e instanceof Error?e.message:'Funding failed');process.exitCode=1;}).finally(()=>prisma.$disconnect());
