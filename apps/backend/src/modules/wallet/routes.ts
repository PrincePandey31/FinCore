import { Router,type Request } from 'express';
import type { PrismaClient } from '../../generated/prisma/client.js';
import type { IdentityConfig } from '../identity/crypto.js';
import { active,audit,denied,forbidden,invalid,lockedSession,rateLimit,type Tx } from '../identity/service.js';
import { beneficiarySelect,createWallet,missing,profileSelect,walletBalance,walletHistory,walletSelect } from './service.js';
import { cleanText,currency,exactBody,id,iso,page,slicePage } from './validation.js';
import { statementPage } from './statement.js';
type Authenticate=(req:Request)=>Promise<{id:string;userId:string}>;
export function createWalletRouter(db:PrismaClient,c:IdentityConfig,authenticate:Authenticate) {
  const router=Router();
  // Reuse Phase 4 JWT verification; recheck session and role within the database transaction.
  // No customerId from the client is trusted. The original Phase 4 wallet detail route is retained.
  async function customer<T>(req:Request,write:boolean,work:(tx:Tx,customerId:string,actor:string)=>Promise<T>) {
    const s=await authenticate(req);
    if(write) await rateLimit(db,c,'wallet-write',s.userId,60);
    return db.$transaction(async tx=>{
      const current=await lockedSession(tx,s.id);
      if(!current||!active(current)||current.userId!==s.userId) throw denied();
      if(current.user.role!=='CUSTOMER'||!current.user.customerId) throw forbidden();
      return work(tx,current.user.customerId,current.userId);
    });
  }
  router.get('/customers/me',async(req,res)=>{
    const data=await customer(req,false,async(tx,cid)=>tx.customer.findUniqueOrThrow({where:{id:cid},select:profileSelect}));
    res.json({success:true,data});
  });
  router.patch('/customers/me',async(req,res)=>{
    const data=await customer(req,true,async(tx,cid,actor)=>{
      const b=exactBody(req.body,['name']); const name=cleanText(b.name,2,100);
      const result=await tx.customer.update({where:{id:cid},data:{name},select:profileSelect});
      await audit(tx,actor,'CUSTOMER_PROFILE_UPDATED',cid);return result;
    });res.json({success:true,data});
  });
  router.post('/wallets',async(req,res)=>{
    const data=await customer(req,true,(tx,cid,actor)=>createWallet(tx,actor,cid,currency(exactBody(req.body,['currency']).currency)));
    res.status(201).json({success:true,data});
  });
  router.get('/wallets',async(req,res)=>{
    const result=await customer(req,false,async(tx,cid)=>{
      const p=page(req.query); const after=p.cursor===undefined?undefined:id(p.cursor);
      const rows=await tx.wallet.findMany({where:{customerId:cid,...(after?{id:{gt:after}}:{})},select:walletSelect,orderBy:{id:'asc'},take:p.limit+1});
      return slicePage(rows,p.limit,r=>r.id);
    });res.json({success:true,...result});
  });
  router.get('/wallets/:id/balance',async(req,res)=>{
    const data=await customer(req,false,(tx,cid)=>walletBalance(tx,cid,id(req.params.id)));
    res.json({success:true,data});
  });
  router.get('/wallets/:id/transactions',async(req,res)=>{
    const result=await customer(req,false,async(tx,cid)=>{
      const p=page(req.query,['from','to']);
      const from=req.query.from===undefined?undefined:iso(req.query.from),to=req.query.to===undefined?undefined:iso(req.query.to);
      if(from&&to&&from>=to) throw invalid();
      return walletHistory(tx,cid,id(req.params.id),p.limit,p.cursor,from,to);
    });res.json({success:true,...result});
  });
router.get('/wallets/:id/statement',async(req,res)=>{
    const result=await customer(req,false,async(tx,cid)=>{
      const p=page(req.query,['from','to']);
      const from=req.query.from===undefined?undefined:iso(req.query.from),to=req.query.to===undefined?undefined:iso(req.query.to);
      if(from&&to&&from>=to) throw invalid();
      const walletId=id(req.params.id);
      const rows=await walletHistory(tx,cid,walletId,p.limit,p.cursor,from,to);
      return statementPage(walletId,rows.data,rows.page);
    });
    res.set('Cache-Control','no-store').attachment(`statement-${result.walletId}.json`).type('application/json').json(result);
  });

  router.post('/beneficiaries',async(req,res)=>{
    const data=await customer(req,true,async(tx,cid,actor)=>{
      const b=exactBody(req.body,['walletId','label']);const walletId=id(b.walletId),label=cleanText(b.label);
      const target=await tx.wallet.findFirst({where:{id:walletId,customerId:{not:cid},currency:'INR',account:{isNot:null}},select:{id:true}});
      if(!target) throw missing();
      const row=await tx.beneficiary.create({data:{customerId:cid,walletId,label},select:beneficiarySelect});
      await audit(tx,actor,'BENEFICIARY_CREATED',row.id);return row;
    });res.status(201).json({success:true,data});
  });
  router.get('/beneficiaries',async(req,res)=>{
    const result=await customer(req,false,async(tx,cid)=>{
      const p=page(req.query);const after=p.cursor===undefined?undefined:id(p.cursor);
      const rows=await tx.beneficiary.findMany({where:{customerId:cid,...(after?{id:{gt:after}}:{})},select:beneficiarySelect,orderBy:{id:'asc'},take:p.limit+1});
      return slicePage(rows,p.limit,r=>r.id);
    });res.json({success:true,...result});
  });
  router.get('/beneficiaries/:id',async(req,res)=>{
    const data=await customer(req,false,async(tx,cid)=>{
      const row=await tx.beneficiary.findFirst({where:{id:id(req.params.id),customerId:cid},select:beneficiarySelect});
      if(!row) throw missing();return row;
    });res.json({success:true,data});
  });
  router.patch('/beneficiaries/:id',async(req,res)=>{
    const data=await customer(req,true,async(tx,cid,actor)=>{
      const bid=id(req.params.id),label=cleanText(exactBody(req.body,['label']).label);
      const result=await tx.beneficiary.updateMany({where:{id:bid,customerId:cid},data:{label}});
      if(result.count!==1) throw missing();
      const row=await tx.beneficiary.findUniqueOrThrow({where:{id:bid},select:beneficiarySelect});
      await audit(tx,actor,'BENEFICIARY_UPDATED',bid);return row;
    });res.json({success:true,data});
  });
  router.delete('/beneficiaries/:id',async(req,res)=>{
    await customer(req,true,async(tx,cid,actor)=>{
      const bid=id(req.params.id);const result=await tx.beneficiary.deleteMany({where:{id:bid,customerId:cid}});
      if(result.count!==1) throw missing();await audit(tx,actor,'BENEFICIARY_REMOVED',bid);
    });res.status(204).end();
  });
  return router;
}
