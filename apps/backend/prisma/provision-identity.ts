import 'dotenv/config';
import { prisma } from '../src/config/database.js';
import { hashPassword, passwordOk } from '../src/modules/identity/crypto.js';

async function main() {
  if (process.env.NODE_ENV==='production') throw new Error('Local demo provisioning only');
  const email=(process.env.IDENTITY_SEED_EMAIL??'').trim().toLowerCase();
  const password=process.env.IDENTITY_SEED_PASSWORD;
  const role=process.env.IDENTITY_SEED_ROLE??'CUSTOMER';
  if (!/^[\x21-\x7e]+$/.test(email)||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||email.length>254||!email.endsWith('.invalid')||!passwordOk(password)) throw new Error('Supply a synthetic .invalid email and a password of 12+ characters');
  if (role!=='CUSTOMER'&&role!=='SUPPORT_AGENT'&&role!=='OPERATIONS_ANALYST'&&role!=='FINANCE_ADMIN'&&role!=='PLATFORM_ADMIN') throw new Error('Invalid role');
  const passwordHash=await hashPassword(password);
  const result=await prisma.$transaction(async tx=>{
    if (await tx.identityUser.findUnique({where:{email}})) throw new Error('Identity already exists; no changes made');
    let customerId:string|undefined, walletId:string|undefined;
    if (role==='CUSTOMER') {
      const customer=await tx.customer.create({data:{email,name:'Synthetic Identity Customer'}});
      customerId=customer.id;
      const wallet=await tx.wallet.create({data:{customerId,currency:'INR'}});
      walletId=wallet.id;
      await tx.ledgerAccount.create({data:{walletId,currency:'INR',kind:'WALLET_LIABILITY'}});
    }
    const user=await tx.identityUser.create({data:{email,passwordHash,role,customerId}});
    await tx.auditEvent.create({data:{actorRef:'local-provisioner',action:'IDENTITY_PROVISIONED',entityRef:user.id}});
    return {userId:user.id,role,walletId};
  });
  console.log(JSON.stringify(result));
}
main().catch(()=>{console.error('Provisioning failed; check configuration, email uniqueness and migrations.');process.exitCode=1;}).finally(()=>prisma.$disconnect());
