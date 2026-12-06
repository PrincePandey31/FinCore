import { Prisma } from "../../generated/prisma/client.js";
import { prisma } from "../../config/database.js";
export type Posting = { reference: string; currency: string; reversalOfId?: string; entries: { accountId: string; side: "DEBIT" | "CREDIT"; amountMinor: bigint }[] };
export async function postLedger(input: Posting) {
  if (!input.reference.trim() || !/^[A-Z]{3}$/.test(input.currency) || input.entries.length < 2 || input.entries.length > 100 || input.entries.some(e => e.amountMinor <= 0n || e.amountMinor > 9223372036854775807n || !["DEBIT", "CREDIT"].includes(e.side))) throw new Error("Invalid posting");
  if (input.entries.reduce((s,e)=>s+(e.side==="DEBIT"?e.amountMinor:-e.amountMinor),0n)!==0n) throw new Error("Unbalanced posting");
  return prisma.$transaction(async tx => {
    const t = await tx.ledgerTransaction.create({data:{reference:input.reference,currency:input.currency,reversalOfId:input.reversalOfId}});
    await tx.ledgerEntry.createMany({data:input.entries.map(e=>({...e,transactionId:t.id}))});
    const posted=await tx.ledgerTransaction.update({where:{id:t.id},data:{state:"POSTED"}});
    await tx.auditEvent.create({data:{actorRef:"internal-ledger",action:"LEDGER_POSTED",entityRef:t.id}});
    return posted;
  }, {isolationLevel: Prisma.TransactionIsolationLevel.Serializable});
}
