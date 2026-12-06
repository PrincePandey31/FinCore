import "dotenv/config";
import { randomUUID } from "node:crypto";
import { beforeAll, afterAll, describe, it, expect } from "vitest";
import { prisma } from "../src/config/database.js";
import { postLedger } from "../src/modules/ledger/posting.js";
let a:string,b:string,usd:string,posted:string;
const entries=()=>[{accountId:a,side:"DEBIT" as const,amountMinor:100n},{accountId:b,side:"CREDIT" as const,amountMinor:100n}];
const input=()=>({reference:randomUUID(),currency:"INR",entries:entries()});
beforeAll(async()=>{
 a=(await prisma.ledgerAccount.create({data:{currency:"INR",kind:"CLEARING_ASSET"}})).id;
 b=(await prisma.ledgerAccount.create({data:{currency:"INR",kind:"CLEARING_ASSET"}})).id;
 usd=(await prisma.ledgerAccount.create({data:{currency:"USD",kind:"CLEARING_ASSET"}})).id;
 posted=(await postLedger(input())).id;
});
afterAll(async()=>prisma.$disconnect());
describe("database ledger invariants",()=>{
 it("posts balanced entries",async()=>{expect(await prisma.ledgerEntry.count({where:{transactionId:posted}})).toBe(2);});
 it("rejects unbalanced direct DB posting",async()=>{await expect(prisma.$transaction(async tx=>{const t=await tx.ledgerTransaction.create({data:{reference:randomUUID(),currency:"INR"}});await tx.ledgerEntry.createMany({data:[{transactionId:t.id,accountId:a,side:"DEBIT",amountMinor:100n},{transactionId:t.id,accountId:b,side:"CREDIT",amountMinor:99n}]});await tx.ledgerTransaction.update({where:{id:t.id},data:{state:"POSTED"}});})).rejects.toThrow();});
 it("rejects committed empty draft",async()=>{await expect(prisma.ledgerTransaction.create({data:{reference:randomUUID(),currency:"INR"}})).rejects.toThrow();});
 it("rejects negative entry in database",async()=>{await expect(prisma.$transaction(async tx=>{const t=await tx.ledgerTransaction.create({data:{reference:randomUUID(),currency:"INR"}});await tx.ledgerEntry.create({data:{transactionId:t.id,accountId:a,side:"DEBIT",amountMinor:-1n}});})).rejects.toThrow();});
 it("rejects mismatched currency",async()=>{const x=input();x.entries[1].accountId=usd;await expect(postLedger(x)).rejects.toThrow();});
 it("rejects entry update",async()=>{await expect(prisma.ledgerEntry.updateMany({where:{transactionId:posted},data:{amountMinor:1n}})).rejects.toThrow();});
 it("rejects entry deletion",async()=>{await expect(prisma.ledgerEntry.deleteMany({where:{transactionId:posted}})).rejects.toThrow();});
 it("rejects late entry",async()=>{await expect(prisma.ledgerEntry.create({data:{transactionId:posted,accountId:a,side:"DEBIT",amountMinor:1n}})).rejects.toThrow();});
 it("rejects duplicate reference",async()=>{const x=input();await postLedger(x);await expect(postLedger(x)).rejects.toThrow();});
 it("reverses exactly once",async()=>{const x={...input(),reversalOfId:posted,entries:[{accountId:a,side:"CREDIT" as const,amountMinor:100n},{accountId:b,side:"DEBIT" as const,amountMinor:100n}]};await postLedger(x);await expect(postLedger({...x,reference:randomUUID()})).rejects.toThrow();});
 it("rejects incorrect reversal",async()=>{const t=await postLedger(input());await expect(postLedger({...input(),reversalOfId:t.id})).rejects.toThrow();});
 it("rejects posted transaction deletion",async()=>{await expect(prisma.ledgerTransaction.delete({where:{id:posted}})).rejects.toThrow();});
});
