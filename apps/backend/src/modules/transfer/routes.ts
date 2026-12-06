import { Router,type Request } from 'express';
import type { PrismaClient } from '../../generated/prisma/client.js';
import type { IdentityConfig } from '../identity/crypto.js';
import { rateLimit } from '../identity/service.js';
import { executeTransfer,type TransferActor } from './service.js';
import { parseTransfer } from './validation.js';
export function createTransferRouter(db:PrismaClient,c:IdentityConfig,authenticate:(req:Request)=>Promise<TransferActor>) {
  const router=Router();
  router.post('/transfers',async(req,res)=>{
    const actor=await authenticate(req);
    await rateLimit(db,c,'transfer-execute',actor.userId,60);
    const input=parseTransfer(req.body,req.get('Idempotency-Key'));
    const result=await executeTransfer(db,actor,input);
    res.status(result.replayed?200:201).json({success:true,...result});
  });
  return router;
}
