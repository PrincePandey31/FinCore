import "dotenv/config";
import { prisma } from "../src/config/database.js";
import { postLedger } from "../src/modules/ledger/posting.js";
async function main() {
 const c=await prisma.customer.upsert({where:{email:"demo@example.invalid"},update:{},create:{email:"demo@example.invalid",name:"Synthetic Customer"}});
 const w=await prisma.wallet.upsert({where:{customerId_currency:{customerId:c.id,currency:"INR"}},update:{},create:{customerId:c.id,currency:"INR"}});
 const a=await prisma.ledgerAccount.findUnique({where:{walletId:w.id}}) ?? await prisma.ledgerAccount.create({data:{walletId:w.id,currency:"INR",kind:"WALLET_LIABILITY"}});
 const clearingId="00000000-0000-4000-8000-000000000001";
 // Avoid UPDATE triggers on immutable accounts: use insert only when absent.
 const clearing=await prisma.ledgerAccount.findUnique({where:{id:clearingId}}) ?? await prisma.ledgerAccount.create({data:{id:clearingId,currency:"INR",kind:"CLEARING_ASSET"}});
 if (!(await prisma.ledgerTransaction.findUnique({where:{reference:"seed:opening:demo:v1"}}))) await postLedger({reference:"seed:opening:demo:v1",currency:"INR",entries:[{accountId:clearing.id,side:"DEBIT",amountMinor:500000n},{accountId:a.id,side:"CREDIT",amountMinor:500000n}]});
 console.log("Synthetic seed available (INR 5000.00)");
}
main().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>prisma.$disconnect());
